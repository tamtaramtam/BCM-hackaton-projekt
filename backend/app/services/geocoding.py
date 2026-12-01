"""Geokodowanie przez OpenStreetMap Nominatim (adres / nazwa miejsca -> współrzędne).

Zasady Nominatim: maks. 1 zapytanie na sekundę, identyfikujący User-Agent, wyniki w cache.
Szukamy tylko w Gdańsku (viewbox + bounded). Brak trafienia = brak współrzędnych
(zapisujemy też w cache, żeby nie pytać ponownie).
"""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from app.scrapers.common import PoliteClient, clean_text

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
# Gdańsk: zachód, północ, wschód, południe
GDANSK_VIEWBOX = (18.42, 54.45, 18.96, 54.27)
CACHE_PATH = Path(__file__).resolve().parents[2] / "geocode_cache.json"
ATTRIBUTION = "Dane © OpenStreetMap contributors (ODbL), geokodowanie Nominatim"

_lock = threading.Lock()


def in_gdansk(lat: float, lon: float) -> bool:
    west, north, east, south = GDANSK_VIEWBOX
    return south <= lat <= north and west <= lon <= east


class Geocoder:
    def __init__(self, cache_path: Path = CACHE_PATH) -> None:
        self.cache_path = cache_path
        self._cache: dict[str, Any] = {}
        if cache_path.exists():
            try:
                self._cache = json.loads(cache_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                self._cache = {}
        self.requests = 0

    def save(self) -> None:
        with _lock:
            self.cache_path.write_text(json.dumps(self._cache, ensure_ascii=False, indent=0), encoding="utf-8")

    async def search(self, client: PoliteClient, query: str, limit: int = 1) -> list[dict[str, Any]]:
        """Wyniki w Gdańsku: [{lat, lon, name, display_name, type}]. Z cache, jeśli już pytaliśmy."""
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
        self.requests += 1
        try:
            response = await client.get(NOMINATIM_URL, params=params)
            raw = response.json()
        except Exception:  # noqa: BLE001 - brak geokodowania nie blokuje scrapera ani planu
            return []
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
        self._cache[key] = results
        return results


def nominatim_client() -> PoliteClient:
    # Polityka Nominatim: najwyżej 1 zapytanie na sekundę
    return PoliteClient(delay_seconds=1.1)
