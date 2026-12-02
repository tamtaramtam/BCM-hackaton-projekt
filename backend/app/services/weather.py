"""Prognoza pogody godzinowej z WeatherAPI.com (free: 3 dni, 100 tys. zapytań/mies.).

Dalsze dni (do 16) — zapasowo Open-Meteo (bez klucza, CC BY 4.0), żeby wybór dnia w kalendarzu
nie kończył się „brakiem prognozy” już od czwartego dnia.

Deszcz w danej godzinie: ``will_it_rain = 1`` albo ``chance_of_rain >= 50`` albo ``precip_mm >= 0.5``.
Brak klucza / błąd API -> ``available = False`` (plan działa dalej, tylko bez planu B na deszcz).
"""

from __future__ import annotations

import time as _time
from dataclasses import dataclass, field
from datetime import date, time, timedelta
from typing import Any

import httpx

from app.config import get_settings
from app.scrapers.common import USER_AGENT

WEATHERAPI_URL = "https://api.weatherapi.com/v1/forecast.json"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
ATTRIBUTION = "Powered by WeatherAPI.com"
OPEN_METEO_ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)"
OPEN_METEO_MAX_DAYS = 16
# kody WMO -> krótki opis (tylko te, które Open-Meteo faktycznie zwraca)
WMO_CODES = {
    0: "Bezchmurnie", 1: "Przeważnie bezchmurnie", 2: "Częściowe zachmurzenie", 3: "Pochmurno",
    45: "Mgła", 48: "Szadź", 51: "Lekka mżawka", 53: "Mżawka", 55: "Gęsta mżawka",
    56: "Marznąca mżawka", 57: "Marznąca mżawka", 61: "Słaby deszcz", 63: "Deszcz", 65: "Ulewa",
    66: "Marznący deszcz", 67: "Marznący deszcz", 71: "Słaby śnieg", 73: "Śnieg", 75: "Intensywny śnieg",
    77: "Ziarna śniegu", 80: "Przelotny deszcz", 81: "Przelotne opady", 82: "Gwałtowne opady",
    85: "Przelotny śnieg", 86: "Intensywny przelotny śnieg", 95: "Burza", 96: "Burza z gradem",
    99: "Burza z gradem",
}
CACHE_SECONDS = 30 * 60
RAIN_CHANCE = 50
RAIN_MM = 0.5
SNOW_CHANCE = 50
SNOW_CM = 0.2
GDANSK = (54.352, 18.646)

_cache: dict[tuple[str, float, float], tuple[float, dict]] = {}


@dataclass
class HourForecast:
    hour: time
    temp_c: float | None
    chance_of_rain: int | None
    will_it_rain: bool
    precip_mm: float | None
    condition: str | None
    chance_of_snow: int | None = None
    will_it_snow: bool = False
    snow_cm: float | None = None

    @property
    def rainy(self) -> bool:
        return (
            self.will_it_rain
            or (self.chance_of_rain is not None and self.chance_of_rain >= RAIN_CHANCE)
            or (self.precip_mm is not None and self.precip_mm >= RAIN_MM and not self.snowy)
        )

    @property
    def snowy(self) -> bool:
        return (
            self.will_it_snow
            or (self.chance_of_snow is not None and self.chance_of_snow >= SNOW_CHANCE)
            or (self.snow_cm is not None and self.snow_cm >= SNOW_CM)
        )

    @property
    def bad_weather(self) -> bool:
        """Opad (deszcz albo śnieg) — wtedy plan B: tylko pod dachem."""
        return self.rainy or self.snowy

    @property
    def precipitation(self) -> str | None:
        if self.rainy and self.snowy:
            return "deszcz ze śniegiem"
        return "śnieg" if self.snowy else "deszcz" if self.rainy else None

    def to_dict(self) -> dict[str, Any]:
        return {
            "hour": self.hour.strftime("%H:%M"),
            "temp_c": self.temp_c,
            "chance_of_rain": self.chance_of_rain,
            "chance_of_snow": self.chance_of_snow,
            "precip_mm": self.precip_mm,
            "snow_cm": self.snow_cm,
            "condition": self.condition,
            "rainy": self.rainy,
            "snowy": self.snowy,
            "bad_weather": self.bad_weather,
        }


@dataclass
class DayForecast:
    day: date
    available: bool
    hours: list[HourForecast] = field(default_factory=list)
    reason: str | None = None
    attribution: str = ATTRIBUTION
    # Godziny następnego dnia: opad trwający po północy nie kończy się „o 23:59”.
    next_hours: list[HourForecast] = field(default_factory=list)

    def bad_weather_between(self, start: time, end: time) -> bool:
        """Czy w godzinach [start, end] prognoza przewiduje opad (deszcz albo śnieg)."""
        if not self.available:
            return False
        return any(h.bad_weather for h in self.hours if start.replace(minute=0) <= h.hour <= end)

    def rainy_between(self, start: time, end: time) -> bool:  # zgodność wstecz
        return self.bad_weather_between(start, end)

    def _periods(self, test) -> list[tuple[time, time]]:
        periods: list[tuple[time, time]] = []
        for h in self.hours:
            if not test(h):
                continue
            end = time(h.hour.hour + 1) if h.hour.hour < 23 else time(23, 59)
            if periods and periods[-1][1] == h.hour:
                periods[-1] = (periods[-1][0], end)
            else:
                periods.append((h.hour, end))
        return periods

    def _overnight_end(self, test) -> tuple[time, bool] | None:
        """Gdy opad trwa do końca dnia: (prawdziwy koniec, czy to już następny dzień)."""
        if not self.hours or not test(self.hours[-1]) or self.hours[-1].hour.hour != 23:
            return None
        if not self.next_hours:
            return None
        end_hour = 0
        for h in self.next_hours:
            if h.hour.hour != end_hour or not test(h):
                break
            end_hour += 1
        if end_hour == 0:
            return time(0, 0), True  # kończy się o północy
        if end_hour >= 24:
            return time(23, 59), True  # cały następny dzień
        return time(end_hour), True

    def rain_periods(self) -> list[tuple[time, time]]:
        return self._periods(lambda h: h.rainy)

    def snow_periods(self) -> list[tuple[time, time]]:
        return self._periods(lambda h: h.snowy)

    def bad_weather_periods(self) -> list[tuple[time, time]]:
        return self._periods(lambda h: h.bad_weather)

    def summary(self) -> str:
        if not self.available:
            return "Brak prognozy pogody."
        parts = []
        for label, periods in (("śnieg", self.snow_periods()), ("deszcz", self.rain_periods())):
            if periods:
                parts.append(f"Prawdopodobny {label}: " + ", ".join(f"{a:%H:%M}–{b:%H:%M}" for a, b in periods) + ".")
        return " ".join(parts) or "Bez opadów w prognozie."

    def to_dict(self) -> dict[str, Any]:
        def fmt(periods: list[tuple[time, time]], test) -> list[dict[str, Any]]:
            items: list[dict[str, Any]] = [{"from": f"{a:%H:%M}", "to": f"{b:%H:%M}"} for a, b in periods]
            # „to” zostaje w obrębie dnia (zgodność z filtrami okna); „until” to prawdziwy koniec.
            if items and items[-1]["to"] == "23:59" and (overnight := self._overnight_end(test)):
                end, next_day = overnight
                items[-1]["until"] = f"{end:%H:%M}"
                items[-1]["until_next_day"] = next_day
            return items

        return {
            "date": self.day.isoformat(),
            "available": self.available,
            "reason": self.reason,
            "summary": self.summary(),
            "rain_periods": fmt(self.rain_periods(), lambda h: h.rainy),
            "snow_periods": fmt(self.snow_periods(), lambda h: h.snowy),
            "bad_weather_periods": fmt(self.bad_weather_periods(), lambda h: h.bad_weather),
            "hours": [h.to_dict() for h in self.hours],
            "attribution": self.attribution if self.available else None,
        }


def parse_weatherapi(payload: dict[str, Any], day: date) -> DayForecast:
    for forecast_day in payload.get("forecast", {}).get("forecastday", []):
        if forecast_day.get("date") != day.isoformat():
            continue
        hours = []
        for h in forecast_day.get("hour", []):
            stamp = h.get("time", "")  # "2026-12-05 15:00"
            try:
                hour = time.fromisoformat(stamp.split(" ")[1])
            except (IndexError, ValueError):
                continue
            hours.append(HourForecast(
                hour=hour,
                temp_c=h.get("temp_c"),
                chance_of_rain=h.get("chance_of_rain"),
                will_it_rain=h.get("will_it_rain") == 1,
                precip_mm=h.get("precip_mm"),
                condition=(h.get("condition") or {}).get("text"),
                chance_of_snow=h.get("chance_of_snow"),
                will_it_snow=h.get("will_it_snow") == 1,
                snow_cm=h.get("snow_cm"),
            ))
        return DayForecast(day=day, available=True, hours=hours)
    return DayForecast(day=day, available=False, reason="Prognoza nie obejmuje tego dnia (WeatherAPI free: 3 dni)")


def parse_open_meteo(payload: dict[str, Any], day: date) -> DayForecast:
    hourly = payload.get("hourly") or {}
    stamps = hourly.get("time") or []

    def column(name: str) -> list[Any]:
        values = hourly.get(name) or []
        return values if len(values) == len(stamps) else [None] * len(stamps)

    temps, chances, precip = column("temperature_2m"), column("precipitation_probability"), column("rain")
    snow, codes = column("snowfall"), column("weather_code")
    hours = []
    for i, stamp in enumerate(stamps):  # "2026-12-05T15:00"
        if not stamp.startswith(day.isoformat()):
            continue
        try:
            hour = time.fromisoformat(stamp.split("T")[1])
        except (IndexError, ValueError):
            continue
        code = codes[i]
        hours.append(HourForecast(
            hour=hour,
            temp_c=temps[i],
            chance_of_rain=chances[i],
            will_it_rain=False,
            precip_mm=precip[i],
            condition=WMO_CODES.get(code) if code is not None else None,
            snow_cm=snow[i],
        ))
    if not hours:
        return DayForecast(day=day, available=False, reason="Open-Meteo nie podało prognozy na ten dzień")
    return DayForecast(day=day, available=True, hours=hours, attribution=OPEN_METEO_ATTRIBUTION)


def get_open_meteo(day: date, lat: float, lon: float) -> DayForecast:
    """Zapasowa prognoza do 16 dni naprzód (bez klucza)."""
    from datetime import datetime

    from app.scrapers.common import WARSAW

    ahead = (day - datetime.now(WARSAW).date()).days
    if ahead < 0 or ahead >= OPEN_METEO_MAX_DAYS:
        return DayForecast(day=day, available=False, reason="Prognoza jest dostępna najwyżej 16 dni naprzód")
    cache_key = ("om:" + day.isoformat(), round(lat, 2), round(lon, 2))
    cached = _cache.get(cache_key)
    if cached and _time.monotonic() - cached[0] < CACHE_SECONDS:
        return parse_open_meteo(cached[1], day)
    try:
        response = httpx.get(
            OPEN_METEO_URL,
            params={
                "latitude": f"{lat:.4f}", "longitude": f"{lon:.4f}",
                "hourly": "temperature_2m,precipitation_probability,rain,snowfall,weather_code",
                "timezone": "Europe/Warsaw", "start_date": day.isoformat(), "end_date": day.isoformat(),
            },
            headers={"User-Agent": USER_AGENT},
            timeout=15,
        )
        response.raise_for_status()
        payload = response.json()
    except Exception as exc:  # noqa: BLE001 - brak pogody nie blokuje planu
        return DayForecast(day=day, available=False, reason=f"Open-Meteo niedostępne: {exc.__class__.__name__}")
    _cache[cache_key] = (_time.monotonic(), payload)
    return parse_open_meteo(payload, day)


def get_forecast(day: date, lat: float = GDANSK[0], lon: float = GDANSK[1]) -> DayForecast:
    """Prognoza dnia; gdy opad trwa do północy, dociągamy następny dzień, żeby podać prawdziwy koniec."""
    forecast = _forecast_for_day(day, lat, lon)
    last = forecast.hours[-1] if forecast.available and forecast.hours else None
    if last is not None and last.hour.hour == 23 and last.bad_weather:
        following = _forecast_for_day(day + timedelta(days=1), lat, lon)
        if following.available:
            forecast.next_hours = following.hours
    return forecast


def _forecast_for_day(day: date, lat: float, lon: float) -> DayForecast:
    """WeatherAPI (dokładniejsze, 3 dni), a gdy nie obejmuje dnia albo nie działa — Open-Meteo."""
    primary = _get_weatherapi(day, lat, lon)
    if primary.available:
        return primary
    # Gdy żadne źródło nie ma prognozy, powód z Open-Meteo jest trafniejszy (zasięg 16 dni).
    return get_open_meteo(day, lat, lon)


def _get_weatherapi(day: date, lat: float, lon: float) -> DayForecast:
    key = get_settings().weatherapi_key
    if not key:
        return DayForecast(day=day, available=False, reason="Brak WEATHERAPI_KEY w backend/.env")
    cache_key = (day.isoformat(), round(lat, 2), round(lon, 2))
    cached = _cache.get(cache_key)
    if cached and _time.monotonic() - cached[0] < CACHE_SECONDS:
        return parse_weatherapi(cached[1], day)
    try:
        response = httpx.get(
            WEATHERAPI_URL,
            params={"key": key, "q": f"{lat:.4f},{lon:.4f}", "days": 3, "lang": "pl", "aqi": "no", "alerts": "no"},
            headers={"User-Agent": USER_AGENT},
            timeout=15,
        )
        response.raise_for_status()
        payload = response.json()
    except Exception as exc:  # noqa: BLE001 - brak pogody nie blokuje planu
        return DayForecast(day=day, available=False, reason=f"WeatherAPI niedostępne: {exc.__class__.__name__}")
    _cache[cache_key] = (_time.monotonic(), payload)
    return parse_weatherapi(payload, day)
