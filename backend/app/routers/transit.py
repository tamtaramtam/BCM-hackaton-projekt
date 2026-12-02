from datetime import date, datetime, time
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query

from app.scrapers.common import WARSAW
from app.services.geocoding import ATTRIBUTION as OSM_ATTRIBUTION
from app.services.geocoding import Geocoder, nominatim_client
from app.transit.places import (
    gdansk_places_attribution,
    list_gdansk_places,
    normalize as normalize_place,
    search_gdansk_places,
    search_stops,
)
from app.transit.router import RouteOptions, describe_route, plan_route
from app.transit.store import TransitDataMissing, get_day

router = APIRouter(prefix="/api", tags=["transit"])

TRANSIT_ATTRIBUTION = "Rozkład: ZTM Gdańsk (GTFS, CC0) przez Mobility Database"


def load_day(day: date):
    try:
        return get_day(day)
    except TransitDataMissing as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/places/landmarks")
def gdansk_landmarks(
    kind: Annotated[Literal["district", "landmark"] | None, Query(description="district = dzielnica, landmark = ważny punkt")] = None,
    category: Annotated[str | None, Query(description="Np. dzielnica, transport, uczelnia, kultura, rekreacja, sport")] = None,
) -> dict[str, object]:
    """Katalog zweryfikowanych dzielnic i ważnych punktów Gdańska ze współrzędnymi (lotnisko, Stare Miasto, dworce, uczelnie…)."""
    items = list_gdansk_places(kind=kind, category=category)
    categories = sorted({item["category"] for item in list_gdansk_places()})
    return {
        "total": len(items),
        "categories": categories,
        "places": items,
        "attribution": gdansk_places_attribution(),
    }


@router.get("/places")
async def places(
    q: Annotated[str, Query(min_length=2, description="Np. 'Lotnisko', 'Stare Miasto', 'Zaspa', 'Plac Solidarności'")],
    date_: Annotated[date | None, Query(alias="date")] = None,
    limit: Annotated[int, Query(ge=1, le=20)] = 8,
) -> dict[str, object]:
    """Podpowiedzi punktu startu: dzielnice i ważne punkty Gdańska + przystanki ZTM + adresy z mapy."""
    day = date_ or datetime.now(WARSAW).date()
    results: list[dict] = []
    seen_names: set[str] = set()

    def add_unique(item: dict) -> None:
        key = f"{item.get('kind')}:{normalize_place(str(item.get('name') or ''))}"
        if key not in seen_names:
            seen_names.add(key)
            results.append(item)

    # 1. Zweryfikowane dzielnice i ważne punkty (lotnisko, Stare Miasto, dworce, uczelnie) — natychmiastowo
    needle = normalize_place(q)
    landmark_hits = search_gdansk_places(q, limit=min(5, limit))
    exact_landmark = any(
        needle == normalize_place(hit["name"])
        or any(needle == normalize_place(alias) for alias in hit.get("aliases") or [])
        for hit in landmark_hits
    )
    for hit in landmark_hits:
        add_unique(hit)

    # 2. Przystanki ZTM (grupa słupków o tej samej nazwie)
    try:
        for stop in search_stops(get_day(day), q, limit):
            add_unique(stop)
    except TransitDataMissing:
        pass  # bez rozkładu zostają ważne punkty i wyniki z mapy

    # 3. Nominatim dla konkretnych adresów / ulic albo gdy lokalnie było mało trafień
    has_digits = any(ch.isdigit() for ch in q)
    if has_digits or (len(results) < 3 and not exact_landmark):
        geocoder = Geocoder()
        async with nominatim_client() as client:
            for hit in await geocoder.search(client, f"{q}, Gdańsk", limit=3):
                add_unique(
                    {
                        "kind": "place",
                        "name": hit["name"],
                        "lat": hit["lat"],
                        "lon": hit["lon"],
                        "description": hit["display_name"],
                        "type": hit["type"],
                    }
                )
        geocoder.save()

    return {
        "query": q,
        "results": results[:limit],
        "attribution": [gdansk_places_attribution(), TRANSIT_ATTRIBUTION, OSM_ATTRIBUTION],
    }


def _direct_mode_route(
    *,
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
    depart_s: int,
    day: date,
    mode: Literal["walk", "bike", "car"],
    walk_speed: Literal["normal", "slow"] = "normal",
) -> dict[str, object]:
    """Jedna noga ORS (pieszo / rower / auto) — bez ZTM."""
    from app.services.ors_routing import resolve_route
    from app.transit.router import WALK_KMH, hhmm

    walk_mps = WALK_KMH.get(walk_speed, WALK_KMH["normal"]) * 1000 / 3600
    geometry = resolve_route(
        from_lat,
        from_lon,
        to_lat,
        to_lon,
        mode=mode,
        walk_mps=walk_mps if mode == "walk" else None,
    )
    minutes = int(geometry["minutes"])
    arrive_s = depart_s + minutes * 60
    leg_type = mode
    labels = {"walk": "Pieszo", "bike": "Rowerem", "car": "Samochodem"}
    leg = {
        "type": leg_type,
        "from": {"name": "Start", "lat": from_lat, "lon": from_lon},
        "to": {"name": "Cel", "lat": to_lat, "lon": to_lon},
        "meters": geometry["meters"],
        "minutes": minutes,
        "depart": hhmm(depart_s),
        "arrive": hhmm(arrive_s),
        "path": geometry["path"],
        "geometry_source": geometry["geometry_source"],
    }
    return {
        "depart": leg["depart"],
        "arrive": leg["arrive"],
        "depart_s": depart_s,
        "arrive_s": arrive_s,
        "duration_min": minutes,
        "transfers": 0,
        "walk_meters": geometry["meters"] if mode == "walk" else 0,
        "lines": [],
        "legs": [leg],
        "date": day.isoformat(),
        "summary": f"{labels[mode]} ok. {minutes} min ({geometry['meters']} m).",
        "attribution": TRANSIT_ATTRIBUTION,
        "geometry_source": geometry["geometry_source"],
        "travel_mode": mode,
    }


@router.get("/transit/route")
def transit_route(
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
    date_: Annotated[date | None, Query(alias="date", description="Domyślnie dziś")] = None,
    time_: Annotated[time | None, Query(alias="time", description="Godzina wyjścia, domyślnie teraz")] = None,
    max_transfers: Annotated[int, Query(ge=0, le=3)] = 2,
    walk_speed: Literal["normal", "slow"] = "normal",
    max_walk_m: Annotated[int, Query(ge=100, le=2000)] = 800,
    wheelchair: bool = False,
    mode: Literal["transit", "walk", "bike", "car"] = "transit",
) -> dict[str, object]:
    """Trasa: ZTM + pieszo, albo wyłącznie pieszo / rower / samochód (ORS).

    Odcinki: OpenRouteService (po drogach), a gdy brak klucza/limitu — linia prosta.
    """
    now = datetime.now(WARSAW)
    day = date_ or now.date()
    start = time_ or now.time()
    depart_s = start.hour * 3600 + start.minute * 60

    if mode in ("walk", "bike", "car"):
        return _direct_mode_route(
            from_lat=from_lat,
            from_lon=from_lon,
            to_lat=to_lat,
            to_lon=to_lon,
            depart_s=depart_s,
            day=day,
            mode=mode,
            walk_speed=walk_speed,
        )

    opts = RouteOptions(max_transfers=max_transfers, walk_speed=walk_speed, max_walk_m=max_walk_m, wheelchair=wheelchair)
    route = None
    try:
        transit_day = get_day(day)
        route = plan_route(
            transit_day,
            (from_lat, from_lon),
            (to_lat, to_lon),
            depart_s,
            opts,
        )
    except TransitDataMissing:
        route = None
    except Exception:  # noqa: BLE001 — ZTM nie może wywalić całej strony planu
        route = None

    if route is None:
        return _direct_mode_route(
            from_lat=from_lat,
            from_lon=from_lon,
            to_lat=to_lat,
            to_lon=to_lon,
            depart_s=depart_s,
            day=day,
            mode="walk",
            walk_speed=walk_speed,
        )

    walk_sources = {
        leg.get("geometry_source")
        for leg in route.get("legs", [])
        if leg.get("type") == "walk" and leg.get("geometry_source")
    }
    return {
        **route,
        "date": day.isoformat(),
        "summary": describe_route(route),
        "attribution": TRANSIT_ATTRIBUTION,
        "walk_geometry_sources": sorted(s for s in walk_sources if s),
    }


@router.get("/routing/walk")
def walk_route(
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
    mode: Literal["walk", "bike", "car"] = "walk",
) -> dict[str, object]:
    """Pieszo / rower / auto: ORS albo linia prosta. Zawsze zwraca path."""
    from app.services.ors_routing import resolve_route

    geometry = resolve_route(from_lat, from_lon, to_lat, to_lon, mode=mode)
    return {"ok": True, **geometry}
