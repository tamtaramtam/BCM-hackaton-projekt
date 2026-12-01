"""Geokodowanie przez OpenStreetMap Nominatim (adres / nazwa miejsca -> współrzędne).

Zasady Nominatim: maks. 1 zapytanie na sekundę, identyfikujący User-Agent, wyniki w cache.
Szukamy tylko w Gdańsku (viewbox + bounded). Brak trafienia = brak współrzędnych
(zapisujemy też w cache, żeby nie pytać ponownie).
"""

from __future__ import annotations

import asyncio
import json
import threading
import time
from pathlib import Path
from typing import Any

import httpx

from app.scrapers.common import PoliteClient, clean_text

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
# Gdańsk: zachód, północ, wschód, południe
GDANSK_VIEWBOX = (18.42, 54.45, 18.96, 54.27)
CACHE_PATH = Path(__file__).resolve().parents[2] / "geocode_cache.json"
ATTRIBUTION = "Dane © OpenStreetMap contributors (ODbL), geokodowanie Nominatim"
MIN_REQUEST_INTERVAL = 1.1

_lock = threading.Lock()
_request_lock = asyncio.Lock()
_cache_lock = threading.Lock()
_cache_by_path: dict[str, dict[str, Any]] = {}
_last_request_at = 0.0


class GeocodingRequestError(RuntimeError):
    """Nominatim did not return a valid response."""


def in_gdansk(lat: float, lon: float) -> bool:
    west, north, east, south = GDANSK_VIEWBOX
    return south <= lat <= north and west <= lon <= east


class Geocoder:
    def __init__(self, cache_path: Path = CACHE_PATH) -> None:
        self.cache_path = cache_path
        cache_key = str(cache_path.resolve())
        with _cache_lock:
            if cache_key not in _cache_by_path:
                cached: dict[str, Any] = {}
                if cache_path.exists():
                    try:
                        cached = json.loads(cache_path.read_text(encoding="utf-8"))
                    except json.JSONDecodeError:
                        cached = {}
                _cache_by_path[cache_key] = cached
            self._cache = _cache_by_path[cache_key]
        self.requests = 0

    def save(self) -> None:
        with _lock:
            self.cache_path.write_text(json.dumps(self._cache, ensure_ascii=False, indent=0), encoding="utf-8")

    async def search(
        self,
        client: PoliteClient,
        query: str,
        limit: int = 1,
        *,
        raise_errors: bool = False,
    ) -> list[dict[str, Any]]:
        """Wyniki w Gdańsku: [{lat, lon, name, display_name, type}]. Z cache, jeśli już pytaliśmy."""
        global _last_request_at

        key = f"{limit}|{clean_text(query.lower())}"
        if key in self._cache:
            return self._cache[key] or []
        params = {
            "q": query,
            "format": "jsonv2",
            "limit": limit,
            "countrycodes": "pl",
            "viewbox": ",".join(str(v) for v in GDANSK_VIEWBOX),
            "bounded": 1,
            "accept-language": "pl",
        }
        async with _request_lock:
            if key in self._cache:
                return self._cache[key] or []

            delay = MIN_REQUEST_INTERVAL - (time.monotonic() - _last_request_at)
            if delay > 0:
                await asyncio.sleep(delay)

            _last_request_at = time.monotonic()
            self.requests += 1
            try:
                response = await client.get(NOMINATIM_URL, params=params)
                raw = response.json()
                if not isinstance(raw, list):
                    raise GeocodingRequestError("Usługa geokodowania zwróciła nieprawidłową odpowiedź.")
                results = [
                    {
                        "lat": round(float(item["lat"]), 6),
                        "lon": round(float(item["lon"]), 6),
                        "name": item.get("name") or item.get("display_name", "").split(",")[0],
                        "display_name": item.get("display_name"),
                        "type": item.get("addresstype") or item.get("type"),
                    }
                    for item in raw
                    if in_gdansk(float(item["lat"]), float(item["lon"]))
                ]
            except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
                if raise_errors:
                    raise GeocodingRequestError(
                        "Usługa geokodowania jest chwilowo niedostępna."
                    ) from error
                return []

            self._cache[key] = results
            return results


def nominatim_client() -> PoliteClient:
    # Polityka Nominatim: najwyżej 1 zapytanie na sekundę
    return PoliteClient(delay_seconds=1.1)
