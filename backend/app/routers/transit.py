from datetime import date, datetime, time
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query

from app.scrapers.common import WARSAW
from app.services.geocoding import ATTRIBUTION as OSM_ATTRIBUTION
from app.services.geocoding import Geocoder, nominatim_client
from app.transit.places import search_stops
from app.transit.router import RouteOptions, describe_route, plan_route
from app.transit.store import TransitDataMissing, get_day

router = APIRouter(prefix="/api", tags=["transit"])

TRANSIT_ATTRIBUTION = "Rozkład: ZTM Gdańsk (GTFS, CC0) przez Mobility Database"


def load_day(day: date):
    try:
        return get_day(day)
    except TransitDataMissing as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/places")
async def places(
    q: Annotated[str, Query(min_length=2, description="Np. 'Zaspa', 'Plac Solidarności', 'Orunia'")],
    date_: Annotated[date | None, Query(alias="date")] = None,
    limit: Annotated[int, Query(ge=1, le=20)] = 8,
) -> dict[str, object]:
    """Podpowiedzi punktu startu: przystanki ZTM (grupa słupków o tej samej nazwie) + dzielnice / adresy."""
    day = date_ or datetime.now(WARSAW).date()
    results: list[dict] = []
    try:
        results.extend(search_stops(get_day(day), q, limit))
    except TransitDataMissing:
        pass  # bez rozkładu zostają wyniki z mapy
    geocoder = Geocoder()
    async with nominatim_client() as client:
        for hit in await geocoder.search(client, f"{q}, Gdańsk", limit=3):
            results.append({"kind": "place", "name": hit["name"], "lat": hit["lat"], "lon": hit["lon"],
                            "description": hit["display_name"], "type": hit["type"]})
    geocoder.save()
    return {"query": q, "results": results[:limit], "attribution": [TRANSIT_ATTRIBUTION, OSM_ATTRIBUTION]}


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
) -> dict[str, object]:
    """Trasa komunikacją ZTM (tramwaje, autobusy) + dojście pieszo. Godziny wg rozkładu GTFS."""
    now = datetime.now(WARSAW)
    day = date_ or now.date()
    start = time_ or now.time()
    opts = RouteOptions(max_transfers=max_transfers, walk_speed=walk_speed, max_walk_m=max_walk_m, wheelchair=wheelchair)
    route = plan_route(load_day(day), (from_lat, from_lon), (to_lat, to_lon), start.hour * 3600 + start.minute * 60, opts)
    if route is None:
        raise HTTPException(status_code=404, detail="Nie znaleziono połączenia w ciągu 4 godzin od podanej godziny")
    return {**route, "date": day.isoformat(), "summary": describe_route(route), "attribution": TRANSIT_ATTRIBUTION}
