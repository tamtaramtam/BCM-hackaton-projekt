from datetime import date, datetime, time
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app.attractions.store import AttractionsMissing, kinds, load_attractions, search_attractions
from app.models.attraction import ATTRIBUTION
from app.scrapers.common import WARSAW

router = APIRouter(prefix="/api/attractions", tags=["attractions"])


@router.get("")
def list_attractions(
    date_: Annotated[date | None, Query(alias="date", description="Domyślnie dziś")] = None,
    time_from: Annotated[time | None, Query(description="Otwarte w oknie od…")] = None,
    time_to: Annotated[time | None, Query(description="…do")] = None,
    kind: Annotated[list[str], Query(description="np. muzeum, park, basen (można powtarzać)")] = [],  # noqa: B006
    free: Annotated[bool, Query(description="Tylko z wstępem wolnym wg OSM (fee=no)")] = False,
    accessible: Annotated[bool, Query(description="Tylko dostępne dla wózków (wheelchair=yes/limited)")] = False,
    indoor: Annotated[bool | None, Query(description="true = pod dachem, false = na zewnątrz")] = None,
    near_lat: float | None = None,
    near_lon: float | None = None,
    radius_m: Annotated[int | None, Query(ge=100)] = None,
    q: str | None = None,
    strict: Annotated[bool, Query(description="Pomiń miejsca bez godzin otwarcia w OSM")] = False,
) -> dict[str, object]:
    """Miejsca „stałe” z OpenStreetMap (muzea, parki, baseny…) otwarte w danym dniu / oknie.

    ``open_status``: open / unknown (OSM nie podaje godzin — ``date_label`` mówi „sprawdź na stronie”).
    Zamknięte w tym czasie są pomijane. Brak godzin/ceny/dostępności w OSM = brak danych.
    """
    try:
        attractions = load_attractions()
    except AttractionsMissing as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    day = date_ or datetime.now(WARSAW).date()
    near = (near_lat, near_lon) if near_lat is not None and near_lon is not None else None
    results = search_attractions(attractions, day, time_from, time_to, kind, free, accessible, indoor,
                                 near, radius_m, strict, q)
    return {"date": day.isoformat(), "total": len(results), "attractions": results, "attribution": ATTRIBUTION}


@router.get("/kinds")
def attraction_kinds() -> dict[str, object]:
    """Kategorie miejsc z polskimi etykietami (do filtrów w UI)."""
    return {"kinds": kinds()}
