"""Punkt startu: przystanki ZTM (grupy po nazwie) + dzielnice / adresy z Nominatim."""

from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from typing import Any

from app.transit.store import TransitDay


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.replace("ł", "l").replace("Ł", "L"))
    return "".join(c for c in text if not unicodedata.combining(c)).casefold().strip()


def group_name(stop_name: str) -> str:
    """'Plac Solidarności 01' -> 'Plac Solidarności' (numer słupka na końcu)."""
    return re.sub(r"\s+\d{2}$", "", stop_name).strip()


def stop_groups(day: TransitDay) -> dict[str, dict[str, Any]]:
    groups: dict[str, list[list]] = defaultdict(list)
    for stop in day.stops:
        groups[group_name(stop[1])].append(stop)
    return {
        name: {
            "kind": "stop",
            "name": name,
            "lat": round(sum(s[2] for s in stops) / len(stops), 6),
            "lon": round(sum(s[3] for s in stops) / len(stops), 6),
            "stops": len(stops),
        }
        for name, stops in groups.items()
    }


def search_stops(day: TransitDay, query: str, limit: int = 8) -> list[dict[str, Any]]:
    needle = normalize(query)
    if not needle:
        return []
    scored = []
    for name, group in stop_groups(day).items():
        hay = normalize(name)
        if needle in hay:
            scored.append((0 if hay.startswith(needle) else 1, len(hay), group))
    return [group for *_, group in sorted(scored, key=lambda item: (item[0], item[1]))][:limit]
