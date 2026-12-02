"""POST /api/plan — plan całego dnia (C1) z planem B na deszcz (C4).

Bezstanowe: frontend / agent głosowy odsyła poprzednie zapytanie z dodanym modyfikatorem
("coś bliżej" -> "closer", "bez wieczoru" -> "no_evening") albo z ``exclude_event_ids``.
"""

from __future__ import annotations

from datetime import date, datetime, time
from datetime import date as DateType
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

from app.attractions.store import AttractionsMissing, load_attractions
from app.models.event import AudienceTag, EventType
from app.models.user import ProfilePreferences
from app.routers.events import _repository
from app.scrapers.common import WARSAW
from app.services.event_query import EventRepository
from app.services.geocoding import Geocoder, nominatim_client
from app.services.planner import DEFAULT_MAX_ITEMS, MODIFIERS, Mobility, PlanRequest, default_day_window, plan_day
from app.services.profile_mapping import effects_from_profile
from app.services.weather import get_forecast
from app.transit.places import search_gdansk_places, search_stops
from app.transit.store import TransitDataMissing, get_day

router = APIRouter(prefix="/api/plan", tags=["plan"])

ModifierName = Literal["closer", "no_evening", "cheaper", "indoor_only", "fewer_transfers", "slower", "shorter"]


class StartPoint(BaseModel):
    lat: float | None = None
    lon: float | None = None
    name: str | None = None
    query: str | None = Field(default=None, description="Dzielnica, przystanek albo adres, np. 'Zaspa'")

    @model_validator(mode="after")
    def need_point_or_query(self) -> "StartPoint":
        if (self.lat is None or self.lon is None) and not self.query:
            raise ValueError("Podaj start.lat + start.lon albo start.query")
        return self


class MobilityIn(BaseModel):
    max_transfers: int = Field(default=2, ge=0, le=3)
    walk_speed: Literal["normal", "slow"] = "normal"
    max_walk_m: int = Field(default=800, ge=100, le=2000)
    wheelchair: bool = False
    mode: Literal["transit", "walk", "bike", "car"] = Field(
        default="transit",
        description="Środek transportu: ZTM, pieszo, rower albo samochód",
    )


class PlanIn(BaseModel):
    start: StartPoint
    date: DateType | None = None
    time_from: time | None = Field(default=None, description="Domyślnie za 15 min")
    time_to: time | None = Field(default=None, description="Domyślnie 22:00")
    budget: float | None = Field(default=None, ge=0, description="zł na cały plan; 0 = tylko darmowe")
    types: list[EventType] = []
    audience: list[AudienceTag] = []
    q: str | None = None
    accessible: bool = False
    mobility: MobilityIn = MobilityIn()
    modifiers: list[ModifierName] = []
    exclude_event_ids: list[str] = []
    keep_event_ids: list[str] = []
    weather_aware: bool = True
    include_attractions: bool = Field(default=True, description="Miejsca stałe z OSM (muzea, baseny…) wypełniają luki")
    max_items: int | None = Field(default=None, ge=1, le=6, description="Domyślnie 3 (2 przy profilu 60+ / prosty język)")
    profile: ProfilePreferences | None = Field(
        default=None,
        description="Profil z onboardingu (cookie / konto). Jawne pola zapytania (mobility, max_items) mają pierwszeństwo.",
    )

    model_config = {
        "json_schema_extra": {
            "examples": [{
                "start": {"query": "Zaspa"},
                "date": "2026-12-05",
                "time_from": "12:00",
                "time_to": "20:00",
                "budget": 50,
                "mobility": {"max_transfers": 1, "walk_speed": "normal"},
                "modifiers": [],
            }]
        }
    }


class ReplaceIn(BaseModel):
    request: PlanIn
    plan_event_ids: list[str] = Field(description="id wydarzeń z obecnego planu (w kolejności)")
    drop_event_id: str = Field(description="id wydarzenia, które odpada")


async def resolve_start(start: StartPoint, day: date) -> tuple[tuple[float, float], str]:
    if start.lat is not None and start.lon is not None:
        return (start.lat, start.lon), start.name or "Start"
    query = start.query or ""
    # Najpierw zweryfikowane dzielnice i ważne punkty Gdańska (lotnisko, Stare Miasto, Morena…)
    if landmarks := search_gdansk_places(query, limit=1):
        return (landmarks[0]["lat"], landmarks[0]["lon"]), landmarks[0]["name"]
    try:
        stops = search_stops(get_day(day), query, limit=1)
    except TransitDataMissing:
        stops = []
    if stops:
        return (stops[0]["lat"], stops[0]["lon"]), stops[0]["name"]
    geocoder = Geocoder()
    async with nominatim_client() as client:
        hits = await geocoder.search(client, f"{query}, Gdańsk")
    geocoder.save()
    if hits:
        return (hits[0]["lat"], hits[0]["lon"]), hits[0]["name"]
    raise HTTPException(status_code=422, detail=f"Nie znaleziono miejsca startu „{query}” w Gdańsku")


async def build_plan(body: PlanIn, repo: EventRepository) -> dict[str, object]:
    now = datetime.now(WARSAW)
    day = body.date or now.date()
    default_from, default_to = default_day_window(now) if day == now.date() else (time(10, 0), time(22, 0))
    time_from = body.time_from or default_from
    time_to = body.time_to or default_to
    if time_to <= time_from:
        raise HTTPException(status_code=422, detail="time_to musi być później niż time_from")

    origin, origin_name = await resolve_start(body.start, day)
    effects = effects_from_profile(body.profile)
    explicit = body.mobility.model_fields_set
    travel_mode = (
        body.mobility.mode
        if "mode" in explicit
        else (effects.travel_mode or ("walk" if effects.walk_only else "transit"))
    )
    if travel_mode not in ("transit", "walk", "bike", "car"):
        travel_mode = "transit"
    try:
        transit = None if travel_mode != "transit" else get_day(day)
        transit_note = None
    except TransitDataMissing as exc:
        transit, transit_note = None, str(exc)

    # Mobilność: jawne pola z zapytania > profil > domyślne
    mobility = Mobility(
        max_transfers=body.mobility.max_transfers if "max_transfers" in explicit or effects.max_transfers is None
        else effects.max_transfers,
        walk_speed=body.mobility.walk_speed if "walk_speed" in explicit or effects.walk_speed is None
        else effects.walk_speed,
        max_walk_m=body.mobility.max_walk_m if "max_walk_m" in explicit or effects.max_walk_m is None
        else effects.max_walk_m,
        wheelchair=body.mobility.wheelchair if "wheelchair" in explicit else (body.mobility.wheelchair or effects.wheelchair),
        mode=travel_mode,
    )
    max_items = body.max_items or effects.max_items or DEFAULT_MAX_ITEMS

    request = PlanRequest(
        start=origin,
        start_name=origin_name,
        day=day,
        time_from=time_from,
        time_to=time_to,
        budget=body.budget,
        types=body.types,
        audience=body.audience,
        q=body.q,
        accessible_only=body.accessible,
        mobility=mobility,
        modifiers=list(body.modifiers),
        exclude_event_ids=body.exclude_event_ids,
        keep_event_ids=body.keep_event_ids,
        weather_aware=body.weather_aware,
        max_items=max_items,
        profile=effects,
    )
    forecast = get_forecast(day, *origin) if body.weather_aware else None
    attractions = None
    attractions_note = None
    if body.include_attractions:
        try:
            attractions = load_attractions()
        except AttractionsMissing as exc:
            attractions_note = str(exc)
    result = plan_day(repo.list_active(), request, transit, forecast, attractions)
    if attractions_note:
        result["warnings"].append(f"Bez miejsc stałych: {attractions_note}")
    if transit_note:
        result["warnings"].append(f"Brak rozkładu ZTM — dojazd liczony tylko pieszo. {transit_note}")
    if travel_mode == "walk":
        result["warnings"].append("Trasy tylko pieszo — bez komunikacji miejskiej")
    elif travel_mode == "bike":
        result["warnings"].append("Trasy rowerem — bez komunikacji miejskiej")
    elif travel_mode == "car":
        result["warnings"].append("Trasy samochodem — bez komunikacji miejskiej")
    # Do odesłania z modyfikatorem. exclude_unset: domyślna mobilność nie nadpisze potem profilu.
    result["request"] = body.model_dump(mode="json", exclude_unset=True)
    return result


@router.post("")
async def create_plan(body: PlanIn, repo: Annotated[EventRepository, Depends(_repository)]) -> dict[str, object]:
    """Plan dnia: wydarzenia + dojazd ZTM + przerwy; przy deszczu lub śniegu tylko pod dachem.

    Zmiana planu: odeślij ``request`` z odpowiedzi z dodanym modyfikatorem (``GET /api/plan/modifiers``).
    """
    return await build_plan(body, repo)


@router.post("/replace")
async def replace_event(body: ReplaceIn, repo: Annotated[EventRepository, Depends(_repository)]) -> dict[str, object]:
    """Gdy punkt odpada: zachowaj pozostałe punkty planu i wstaw zamiennik."""
    request = body.request.model_copy(deep=True)
    request.exclude_event_ids = list({*request.exclude_event_ids, body.drop_event_id})
    request.keep_event_ids = [i for i in body.plan_event_ids if i != body.drop_event_id]
    result = await build_plan(request, repo)
    result["replaced_event_id"] = body.drop_event_id
    return result


@router.get("/modifiers")
def modifiers() -> dict[str, object]:
    """Modyfikatory planu z polskimi etykietami — do przycisków w UI i dla agenta głosowego."""
    return {"modifiers": [{"id": key, **value} for key, value in MODIFIERS.items()]}
