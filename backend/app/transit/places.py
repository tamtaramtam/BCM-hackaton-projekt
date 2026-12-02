"""Punkt startu: ważne punkty i dzielnice Gdańska + przystanki ZTM + adresy z Nominatim."""

from __future__ import annotations

import json
import re
import unicodedata
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.transit.store import TransitDay

GDANSK_PLACES_PATH = Path(__file__).with_name("gdansk_places.json")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.replace("ł", "l").replace("Ł", "L"))
    return "".join(c for c in text if not unicodedata.combining(c)).casefold().strip()


@lru_cache(maxsize=1)
def _load_gdansk_places_payload() -> dict[str, Any]:
    return json.loads(GDANSK_PLACES_PATH.read_text(encoding="utf-8"))


def gdansk_places_attribution() -> str:
    return str(_load_gdansk_places_payload().get("attribution") or "OpenStreetMap / ZTM Gdańsk")


def list_gdansk_places(
    *,
    kind: str | None = None,
    category: str | None = None,
) -> list[dict[str, Any]]:
    """Wszystkie zweryfikowane dzielnice i ważne punkty Gdańska (z opcjonalnym filtrem)."""
    places = _load_gdansk_places_payload().get("places", [])
    result = []
    for place in places:
        if kind and place.get("kind") != kind:
            continue
        if category and place.get("category") != category:
            continue
        result.append(dict(place))
    return result


def search_gdansk_places(query: str, limit: int = 8) -> list[dict[str, Any]]:
    """Wyszukuje dzielnice i ważne punkty Gdańska po nazwie i aliasach (np. 'lotnisko', 'stare miasto', 'morena')."""
    needle = normalize(query)
    if not needle:
        return []
    tokens = [tok for tok in needle.split() if tok]
    scored: list[tuple[int, int, dict[str, Any]]] = []
    for place in _load_gdansk_places_payload().get("places", []):
        name_norm = normalize(place["name"])
        aliases_norm = [normalize(alias) for alias in place.get("aliases") or []]
        desc_norm = normalize(place.get("description") or "")
        combined = " ".join([name_norm, *aliases_norm])

        rank: int | None = None
        if needle == name_norm or needle in aliases_norm:
            rank = 0
        elif name_norm.startswith(needle) or any(alias.startswith(needle) for alias in aliases_norm):
            rank = 1
        elif needle in name_norm or any(needle in alias for alias in aliases_norm):
            rank = 2
        elif len(tokens) > 1 and all(tok in combined for tok in tokens):
            rank = 3
        elif len(needle) >= 4 and needle in desc_norm:
            rank = 4

        if rank is not None:
            scored.append(
                (
                    rank,
                    len(name_norm),
                    {
                        "id": place["id"],
                        "kind": place["kind"],
                        "category": place["category"],
                        "name": place["name"],
                        "lat": place["lat"],
                        "lon": place["lon"],
                        "description": place.get("description"),
                        "aliases": place.get("aliases", []),
                    },
                )
            )
    scored.sort(key=lambda item: (item[0], item[1], item[2]["name"]))
    return [place for *_, place in scored[:limit]]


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
