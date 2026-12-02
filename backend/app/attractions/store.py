"""Ładowanie miejsc stałych (plik z ``app.attractions.build``) i filtrowanie po godzinach otwarcia."""

from __future__ import annotations

import json
import threading
from dataclasses import dataclass
from datetime import date, time
from typing import Any

import httpx

from app.attractions.build import KIND_LABELS, data_path
from app.attractions.opening_hours import Ranges, format_ranges, hours_on
from app.config import get_settings
from app.models.attraction import Attraction
from app.scrapers.common import USER_AGENT
from app.services.accessibility import analyze_osm_tags
from app.services.reservation import analyze_attraction_reservation
from app.transit.router import walk_meters

_cache: list[Attraction] | None = None
_lock = threading.Lock()


class AttractionsMissing(RuntimeError):
    pass


def clear_attractions_cache() -> None:
    global _cache
    with _lock:
        _cache = None


def load_attractions() -> list[Attraction]:
    global _cache
    with _lock:
        if _cache is not None:
            return _cache
    path = data_path()
    if path.exists():
        payload = json.loads(path.read_text(encoding="utf-8"))
    elif url := get_settings().attractions_data_url:
        payload = httpx.get(url, headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=True).json()
    else:
        raise AttractionsMissing(
            "Brak listy miejsc. Uruchom: python -m app.attractions.build "
            "albo POST /api/attractions/build"
        )
    loaded = [Attraction.model_validate(item) for item in payload.get("attractions", [])]
    with _lock:
        _cache = loaded
    return loaded


@dataclass
class OpenInfo:
    status: str  # open / closed / unknown
    ranges: Ranges | None  # przedziały otwarcia tego dnia (None = nieznane)

    @property
    def label(self) -> str:
        if self.ranges is None:
            return "godziny: brak danych — sprawdź na stronie"
        if not self.ranges:
            return "dziś zamknięte"
        return "otwarte " + ", ".join(format_ranges(self.ranges))


def open_info(attraction: Attraction, day: date, time_from: time | None = None, time_to: time | None = None) -> OpenInfo:
    ranges = hours_on(attraction.opening_hours_raw, day) if attraction.hours_known else None
    if ranges is None:
        return OpenInfo("unknown", None)
    window_from, window_to = time_from or time(0, 0), time_to or time(23, 59)
    is_open = any(opens < window_to and closes > window_from for opens, closes in ranges)
    return OpenInfo("open" if is_open else "closed", ranges)


def attraction_payload(attraction: Attraction, info: OpenInfo, distance_m: int | None = None) -> dict[str, Any]:
    return {
        **attraction.model_dump(mode="json"),
        "accessibility": analyze_osm_tags(
            attraction.osm_accessibility_tags,
            wheelchair=attraction.wheelchair,
            notes=attraction.accessibility_notes,
            source_name=attraction.source_name,
        ),
        "reservation": analyze_attraction_reservation(attraction),
        "open_status": info.status,
        "open_today": format_ranges(info.ranges) if info.ranges is not None else None,
        "date_label": info.label,
        "distance_m": distance_m,
    }


def search_attractions(
    attractions: list[Attraction],
    day: date,
    time_from: time | None = None,
    time_to: time | None = None,
    kinds: list[str] | None = None,
    free: bool = False,
    accessible: bool = False,
    indoor: bool | None = None,
    near: tuple[float, float] | None = None,
    radius_m: int | None = None,
    strict: bool = False,
    q: str | None = None,
) -> list[dict[str, Any]]:
    results = []
    for attraction in attractions:
        if kinds and attraction.kind not in kinds:
            continue
        if free and attraction.is_free is not True:
            continue
        if accessible and attraction.wheelchair not in ("yes", "limited"):
            continue
        if indoor is not None and attraction.indoor is not indoor:
            continue
        if q and q.lower() not in f"{attraction.name} {attraction.kind_label}".lower():
            continue
        info = open_info(attraction, day, time_from, time_to)
        if info.status == "closed" or (strict and info.status == "unknown"):
            continue
        distance = walk_meters(near[0], near[1], attraction.latitude, attraction.longitude) if near else None
        if radius_m and distance is not None and distance > radius_m:
            continue
        results.append(attraction_payload(attraction, info, distance))
    order = {"open": 0, "unknown": 1}
    results.sort(key=lambda r: (order[r["open_status"]], r["distance_m"] if r["distance_m"] is not None else 0, r["name"]))
    return results


def kinds() -> list[dict[str, str]]:
    return [{"id": kind, "label": label} for kind, label in KIND_LABELS.items()]
