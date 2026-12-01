"""Rate-limited, cached lookup of Gdansk district and street coordinates."""

from __future__ import annotations

import math
import re
import threading
import time

import httpx

GDANSK_DISTRICTS = (
    "Aniołki",
    "Brętowo",
    "Brzeźno",
    "Chełm",
    "Jasień",
    "Kokoszki",
    "Krakowiec-Górki Zachodnie",
    "Letnica",
    "Matarnia",
    "Młyniska",
    "Nowy Port",
    "Oliwa",
    "Olszynka",
    "Orunia-Św. Wojciecha-Lipce",
    "Orunia Górna-Gdańsk Południe",
    "Osowa",
    "Piecki-Migowo",
    "Przeróbka",
    "Przymorze Małe",
    "Przymorze Wielkie",
    "Rudniki",
    "Siedlce",
    "Stogi",
    "Strzyża",
    "Suchanino",
    "Śródmieście",
    "Ujeścisko-Łostowice",
    "VII Dwór",
    "Wrzeszcz Dolny",
    "Wrzeszcz Górny",
    "Wyspa Sobieszewska",
    "Wzgórze Mickiewicza",
    "Zaspa-Młyniec",
    "Zaspa-Rozstaje",
    "Żabianka-Wejhera-Jelitkowo-Tysiąclecia",
)

_NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
_USER_AGENT = (
    "GdanskNaDzis/0.1 "
    "(https://github.com/tamtaramtam/BCM-hackaton-projekt)"
)
_MIN_REQUEST_INTERVAL = 1.05
_CACHE_LIMIT = 256
_cache: dict[tuple[str, str], tuple[float, float]] = {}
_request_lock = threading.Lock()
_last_request_at = 0.0


class GeocoderError(RuntimeError):
    """The geocoding service could not provide a usable result."""


class GeocoderNotFoundError(GeocoderError):
    """No matching Gdansk location was found."""


def geocode_gdansk_location(district: str, street: str | None) -> dict[str, float]:
    global _last_request_at

    clean_street = " ".join((street or "").split())
    clean_street = re.sub(
        r"\s+\d+[A-Za-z]?(?:\s*[/\-]\s*\d+[A-Za-z]?)?$",
        "",
        clean_street,
    )
    key = (district.casefold(), clean_street.casefold())

    with _request_lock:
        cached = _cache.get(key)
        if cached is not None:
            return {"latitude": cached[0], "longitude": cached[1]}

        delay = _MIN_REQUEST_INTERVAL - (time.monotonic() - _last_request_at)
        if delay > 0:
            time.sleep(delay)

        _last_request_at = time.monotonic()
        try:
            response = httpx.get(
                _NOMINATIM_URL,
                params={
                    "q": ", ".join(
                        part for part in (clean_street, district, "Gdańsk", "Polska") if part
                    ),
                    "format": "jsonv2",
                    "limit": 1,
                    "countrycodes": "pl",
                },
                headers={"User-Agent": _USER_AGENT},
                timeout=8.0,
            )
            response.raise_for_status()
            results = response.json()
        except httpx.HTTPError as error:
            raise GeocoderError("Usługa geokodowania jest chwilowo niedostępna.") from error
        except ValueError as error:
            raise GeocoderError("Usługa geokodowania zwróciła nieprawidłową odpowiedź.") from error

        if not isinstance(results, list) or not results:
            raise GeocoderNotFoundError("Nie znaleziono lokalizacji. Sprawdź nazwę ulicy.")

        first_result = results[0]
        if not isinstance(first_result, dict):
            raise GeocoderError("Usługa geokodowania zwróciła nieprawidłową odpowiedź.")

        try:
            latitude = float(first_result["lat"])
            longitude = float(first_result["lon"])
        except (KeyError, TypeError, ValueError) as error:
            raise GeocoderError("Usługa geokodowania zwróciła nieprawidłowe współrzędne.") from error

        if (
            not math.isfinite(latitude)
            or not math.isfinite(longitude)
            or not -90 <= latitude <= 90
            or not -180 <= longitude <= 180
        ):
            raise GeocoderError("Usługa geokodowania zwróciła nieprawidłowe współrzędne.")

        if len(_cache) >= _CACHE_LIMIT:
            _cache.pop(next(iter(_cache)))
        _cache[key] = (latitude, longitude)
        return {"latitude": latitude, "longitude": longitude}
