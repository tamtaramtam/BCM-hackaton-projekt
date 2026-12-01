from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Query

from app.scrapers.common import WARSAW
from app.services.weather import GDANSK, get_forecast

router = APIRouter(prefix="/api", tags=["weather"])


@router.get("/weather")
def weather(
    date_: Annotated[date | None, Query(alias="date", description="Domyślnie dziś; WeatherAPI free = 3 dni")] = None,
    lat: float = GDANSK[0],
    lon: float = GDANSK[1],
) -> dict[str, object]:
    """Prognoza godzinowa + okresy deszczu i śniegu (dla planu B). ``available=false`` gdy brak klucza / dnia."""
    return get_forecast(date_ or datetime.now(WARSAW).date(), lat, lon).to_dict()
