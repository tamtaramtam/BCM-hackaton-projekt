"""Ładowanie dziennych plików rozkładu (z dysku albo z TRANSIT_DATA_URL) z cache w pamięci."""

from __future__ import annotations

import gzip
import json
import threading
from bisect import bisect_left
from collections import OrderedDict, defaultdict
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import httpx

from app.config import get_settings
from app.scrapers.common import USER_AGENT
from app.transit.gtfs_build import default_data_dir, day_file

CACHE_DAYS = 3


class TransitDataMissing(RuntimeError):
    """Brak pliku rozkładu na dany dzień."""


@dataclass
class TransitDay:
    day: date
    feed: dict
    stops: list[list]  # [id, nazwa, lat, lon, kod]
    trips: list[list]  # [linia, kierunek, wózek]
    connections: list[list[int]]  # [z, do, odjazd_s, przyjazd_s, kurs, flagi] posortowane po odjeździe
    footpaths: dict[int, list[tuple[int, int]]]  # przystanek -> [(sąsiad, metry)]
    departures: list[int] = field(default_factory=list)  # odjazdy połączeń (do bisect)
    trip_connections: dict[int, list[int]] = field(default_factory=dict)

    @classmethod
    def from_payload(cls, payload: dict) -> "TransitDay":
        footpaths: dict[int, list[tuple[int, int]]] = defaultdict(list)
        for a, b, meters in payload["footpaths"]:
            footpaths[a].append((b, meters))
            footpaths[b].append((a, meters))
        connections = payload["connections"]
        trip_connections: dict[int, list[int]] = defaultdict(list)
        for index, conn in enumerate(connections):
            trip_connections[conn[4]].append(index)
        return cls(
            day=date.fromisoformat(payload["date"]),
            feed=payload.get("feed", {}),
            stops=payload["stops"],
            trips=payload["trips"],
            connections=connections,
            footpaths=dict(footpaths),
            departures=[c[2] for c in connections],
            trip_connections=dict(trip_connections),
        )

    def first_connection_at(self, seconds: int) -> int:
        return bisect_left(self.departures, seconds)


_cache: OrderedDict[date, TransitDay] = OrderedDict()
_lock = threading.Lock()


def _load_payload(day: date) -> dict:
    settings = get_settings()
    path = day_file(default_data_dir(), day)
    if path.exists():
        with gzip.open(path, "rt", encoding="utf-8") as handle:
            return json.load(handle)
    if settings.transit_data_url:
        url = f"{settings.transit_data_url.rstrip('/')}/{path.name}"
        response = httpx.get(url, headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=True)
        if response.status_code == 200:
            return json.loads(gzip.decompress(response.content))
    raise TransitDataMissing(
        f"Brak rozkładu ZTM na {day.isoformat()}. Uruchom: python -m app.transit.gtfs_build --date {day.isoformat()}"
    )


def get_day(day: date) -> TransitDay:
    with _lock:
        if day in _cache:
            _cache.move_to_end(day)
            return _cache[day]
    loaded = TransitDay.from_payload(_load_payload(day))
    with _lock:
        _cache[day] = loaded
        while len(_cache) > CACHE_DAYS:
            _cache.popitem(last=False)
    return loaded


def available_days(directory: Path | None = None) -> list[date]:
    directory = directory or default_data_dir()
    days = []
    for path in sorted(directory.glob("transit_*.json.gz")):
        try:
            days.append(date.fromisoformat(f"{path.name[8:12]}-{path.name[12:14]}-{path.name[14:16]}"))
        except ValueError:
            continue
    return days
