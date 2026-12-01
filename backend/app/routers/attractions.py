from datetime import date, datetime, time
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query

from app.attractions.store import (
    AttractionsMissing,
    clear_attractions_cache,
    kinds,
    load_attractions,
    search_attractions,
)
from app.models.attraction import ATTRIBUTION
from app.scrapers.common import WARSAW

router = APIRouter(prefix="/api/attractions", tags=["attractions"])


@router.post("/build")
def build_attractions(
    offline: Annotated[
        bool,
        Query(description="Przebuduj z lokalnego overpass_raw.json bez sieci"),
    ] = False,
) -> dict[str, Any]:
    """Pobiera miejsca z Overpass OSM i zapisuje ``attractions_gdansk.json``.

    Publiczne serwery Overpass bywają wolne (ok. 1–kilka minut). Do labu / lokalnego setupu.
    """
    from app.attractions.build import build_dataset

    try:
        result = build_dataset(offline=offline)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - komunikat do UI labu
        raise HTTPException(status_code=502, detail=f"Build atrakcji nieudany: {exc}") from exc
    clear_attractions_cache()
    return {"ok": True, **result}


@router.get("/")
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
