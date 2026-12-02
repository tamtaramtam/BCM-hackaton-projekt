"""Buduje listę miejsc stałych w Gdańsku z OpenStreetMap (Overpass API, licencja ODbL).

    cd backend
    python -m app.attractions.build      # -> backend/attractions_data/attractions_gdansk.json

Jedno zapytanie do Overpass (z kilkoma serwerami zapasowymi). Fakty (godziny, wstęp, dostępność)
wyłącznie z tagów OSM — brak tagu = brak danych.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from app.attractions.opening_hours import is_parseable
from app.config import get_settings
from app.models.attraction import ATTRIBUTION, Attraction
from app.scrapers.common import USER_AGENT, clean_text

OVERPASS_SERVERS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]
QUERY = """[out:json][timeout:60][bbox:54.274,18.429,54.447,18.953];
area["name"="Gdańsk"]["boundary"="administrative"]["admin_level"="8"]->.a;
(
  nwr["tourism"~"^(museum|gallery|zoo|aquarium|viewpoint|attraction)$"]["name"](area.a);
  nwr["amenity"~"^(library|cafe|restaurant|cinema|theatre|arts_centre|community_centre)$"]["name"](area.a);
  nwr["leisure"~"^(park|swimming_pool|ice_rink|sports_centre|escape_game|bowling_alley|trampoline_park)$"]["name"](area.a);
);
out center tags;"""

# (klucz, wartość) -> (kategoria, etykieta, pod dachem, szacowany czas wizyty w min)
KINDS: dict[tuple[str, str], tuple[str, str, bool | None, int]] = {
    ("tourism", "museum"): ("muzeum", "Muzeum", True, 90),
    ("tourism", "gallery"): ("galeria", "Galeria", True, 60),
    ("tourism", "zoo"): ("zoo", "Zoo", False, 120),
    ("tourism", "aquarium"): ("akwarium", "Akwarium", True, 90),
    ("tourism", "viewpoint"): ("punkt_widokowy", "Punkt widokowy", False, 30),
    ("tourism", "attraction"): ("atrakcja", "Atrakcja turystyczna", None, 60),
    ("amenity", "library"): ("biblioteka", "Biblioteka", True, 60),
    ("amenity", "cafe"): ("kawiarnia", "Kawiarnia", True, 45),
    ("amenity", "restaurant"): ("restauracja", "Restauracja", True, 60),
    ("amenity", "cinema"): ("kino", "Kino", True, 120),
    ("amenity", "theatre"): ("teatr", "Teatr", True, 120),
    ("amenity", "arts_centre"): ("dom_kultury", "Dom kultury", True, 60),
    ("amenity", "community_centre"): ("klub_sasiedzki", "Klub sąsiedzki", True, 60),
    ("leisure", "park"): ("park", "Park", False, 60),
    ("leisure", "swimming_pool"): ("basen", "Basen", None, 90),
    ("leisure", "ice_rink"): ("lodowisko", "Lodowisko", None, 90),
    ("leisure", "sports_centre"): ("obiekt_sportowy", "Obiekt sportowy", None, 90),
    ("leisure", "escape_game"): ("escape_room", "Escape room", True, 60),
    ("leisure", "bowling_alley"): ("kregle", "Kręgle", True, 90),
    ("leisure", "trampoline_park"): ("trampoliny", "Park trampolin", True, 60),
}
KIND_LABELS = {kind: label for kind, label, _, _ in KINDS.values()}
WHEELCHAIR_TEXT = {
    "yes": "dostępne dla osób na wózku (wg OpenStreetMap)",
    "limited": "częściowo dostępne dla osób na wózku (wg OpenStreetMap)",
    "no": "niedostępne dla osób na wózku (wg OpenStreetMap)",
}
OSM_ACCESSIBILITY_KEYS = (
    "wheelchair",
    "toilets",
    "toilets:wheelchair",
    "elevator",
    "lift",
    "step_count",
    "ramp",
    "handrail",
    "hearing_loop",
    "changing_table",
)


def data_path() -> Path:
    configured = get_settings().attractions_data_dir
    directory = Path(configured) if configured else Path(__file__).resolve().parents[2] / "attractions_data"
    return directory / "attractions_gdansk.json"


def _kind(tags: dict[str, str]) -> tuple[str, str, bool | None, int] | None:
    for key in ("tourism", "amenity", "leisure"):
        if (key, tags.get(key)) in KINDS:
            return KINDS[(key, tags[key])]
    return None


def _indoor(tags: dict[str, str], default: bool | None, label: str) -> tuple[bool | None, str]:
    if tags.get("indoor") in ("yes", "room") or tags.get("covered") == "yes":
        return True, "OSM: indoor/covered"
    if tags.get("indoor") == "no" or tags.get("covered") == "no":
        return False, "OSM: na zewnątrz"
    if default is None and tags.get("building") and tags["building"] != "no":
        return True, "OSM: budynek"
    if default is None:
        return None, "brak danych"
    return default, f"kategoria: {label.lower()}"


def normalize_url(value: str | None) -> str | None:
    """OSM bywa bez schematu ("hedoniasquash.pl"); nie-URL -> None."""
    value = clean_text(value)
    if not value or " " in value:
        return None
    if not value.startswith(("http://", "https://")):
        value = f"https://{value}"
    return value if "." in value.split("//", 1)[1] else None


def map_element(element: dict[str, Any]) -> Attraction | None:
    tags = element.get("tags") or {}
    name = clean_text(tags.get("name"))
    kind_info = _kind(tags)
    if not name or not kind_info:
        return None
    kind, label, indoor_default, visit = kind_info
    has_website = bool(tags.get("website") or tags.get("contact:website"))
    raw_hours = clean_text(tags.get("opening_hours"))
    if kind == "atrakcja" and not (has_website or tags.get("wikidata")):
        return None  # pomnik/rzeźba bez strony to raczej nie aktywność
    if kind == "kawiarnia" and not raw_hours:
        return None  # tylko kawiarnie ze znanymi godzinami otwarcia w OSM
    if kind == "restauracja" and not (raw_hours and has_website):
        return None  # restauracji w OSM jest kilkaset — bierzemy dobrze opisane (godziny + strona)
    if tags.get("access") in ("private", "no", "customers") and kind in ("basen", "obiekt_sportowy", "kawiarnia", "restauracja"):
        return None
    lat = element.get("lat") or (element.get("center") or {}).get("lat")
    lon = element.get("lon") or (element.get("center") or {}).get("lon")
    if lat is None or lon is None:
        return None

    osm_id = f"{element['type']}/{element['id']}"
    source_url = f"https://www.openstreetmap.org/{osm_id}"
    street = " ".join(filter(None, [tags.get("addr:street") or tags.get("addr:place"), tags.get("addr:housenumber")]))
    address = ", ".join(filter(None, [street or None, tags.get("addr:postcode"), tags.get("addr:city")])) or None
    wheelchair = tags.get("wheelchair")
    osm_a11y = {key: clean_text(tags.get(key)) for key in OSM_ACCESSIBILITY_KEYS if clean_text(tags.get(key))}
    notes = [WHEELCHAIR_TEXT[wheelchair]] if wheelchair in WHEELCHAIR_TEXT else []
    if osm_a11y.get("toilets:wheelchair") == "yes":
        notes.append("Toaleta dostępna dla wózków (wg OpenStreetMap).")
    elif osm_a11y.get("toilets:wheelchair") == "no":
        notes.append("Toaleta niedostępna dla wózków (wg OpenStreetMap).")
    if (steps := osm_a11y.get("step_count")) and steps.isdigit() and int(steps) > 0:
        notes.append(f"Schody: {steps} stopni (wg OpenStreetMap).")
    if osm_a11y.get("ramp") == "yes":
        notes.append("Podjazd / rampa (wg OpenStreetMap).")
    elif osm_a11y.get("ramp") == "no":
        notes.append("Brak podjazdu (wg OpenStreetMap).")
    if (elev := osm_a11y.get("elevator") or osm_a11y.get("lift")) == "yes":
        notes.append("Winda (wg OpenStreetMap).")
    elif elev == "no":
        notes.append("Brak windy (wg OpenStreetMap).")
    if osm_a11y.get("hearing_loop") == "yes":
        notes.append("Pętla indukcyjna (wg OpenStreetMap).")
    if osm_a11y.get("changing_table") == "yes":
        notes.append("Przewijak (wg OpenStreetMap).")
    if description := clean_text(tags.get("wheelchair:description:pl") or tags.get("wheelchair:description")):
        notes.append(description)
    fee = tags.get("fee")
    reservation_raw = (clean_text(tags.get("reservation")) or "").lower()
    reservation = reservation_raw if reservation_raw in {"yes", "recommended", "required", "no"} else None
    indoor, basis = _indoor(tags, indoor_default, label)
    return Attraction(
        id=str(uuid.uuid5(uuid.NAMESPACE_URL, source_url)),
        osm_id=osm_id,
        name=name,
        kind=kind,
        kind_label=label,
        latitude=round(float(lat), 6),
        longitude=round(float(lon), 6),
        address=address,
        opening_hours_raw=raw_hours,
        hours_known=is_parseable(raw_hours),
        wheelchair=wheelchair if wheelchair in WHEELCHAIR_TEXT else None,
        accessibility_notes=" ".join(notes) or None,
        osm_accessibility_tags=osm_a11y,
        is_free=True if fee == "no" else False if fee == "yes" else None,
        reservation=reservation,
        website=normalize_url(tags.get("website") or tags.get("contact:website")),
        phone=tags.get("phone") or tags.get("contact:phone"),
        indoor=indoor,
        indoor_basis=basis,
        visit_minutes=visit,
        source_url=source_url,
    )


def raw_path() -> Path:
    return data_path().with_name("overpass_raw.json")


def fetch_overpass(rounds: int = 5) -> dict[str, Any]:
    """Odpowiedź Overpass; publiczne serwery bywają przeciążone (429/504), więc kilka rund z przerwą.

    Jedno zapytanie trwa zwykle ok. 1 min — cały przebieg w najgorszym razie kilkanaście minut.
    """
    last_error: Exception | None = None
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=90) as client:
        for attempt in range(1, rounds + 1):
            for server in OVERPASS_SERVERS:
                print(f"[{attempt}/{rounds}] {server} … (zapytanie trwa zwykle ok. 1 min)", flush=True)
                started = time.monotonic()
                try:
                    response = client.post(server, data={"data": QUERY})
                    response.raise_for_status()
                    print(f"  OK po {time.monotonic() - started:.0f} s")
                    return response.json()
                except httpx.HTTPStatusError as exc:
                    reason = {429: "za dużo zapytań", 504: "serwer przeciążony"}.get(exc.response.status_code, "")
                    print(f"  HTTP {exc.response.status_code} {reason}", file=sys.stderr, flush=True)
                    last_error = exc
                except Exception as exc:  # noqa: BLE001 - próbujemy następnego serwera
                    print(f"  {exc.__class__.__name__} po {time.monotonic() - started:.0f} s", file=sys.stderr, flush=True)
                    last_error = exc
            if attempt < rounds:
                pause = 30 * attempt
                print(f"Wszystkie serwery zajęte — ponawiam za {pause} s", flush=True)
                time.sleep(pause)
    raise RuntimeError(f"Żaden serwer Overpass nie odpowiedział: {last_error}")


def build(payload: dict[str, Any]) -> list[Attraction]:
    seen: dict[str, Attraction] = {}
    for element in payload.get("elements", []):
        attraction = map_element(element)
        if attraction:
            seen.setdefault(attraction.osm_id, attraction)
    return sorted(seen.values(), key=lambda a: (a.kind, a.name))


def build_dataset(*, offline: bool = False) -> dict[str, Any]:
    """Pobiera Overpass (albo raw offline), zapisuje JSON i zwraca podsumowanie."""
    path = data_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    if offline:
        if not raw_path().exists():
            raise FileNotFoundError(f"Brak {raw_path()} — najpierw uruchom build online")
        payload = json.loads(raw_path().read_text(encoding="utf-8"))
    else:
        try:
            payload = fetch_overpass()
            raw_path().write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        except RuntimeError as exc:
            if not raw_path().exists():
                raise
            print(f"{exc} — używam zapisanej odpowiedzi {raw_path()}", file=sys.stderr)
            payload = json.loads(raw_path().read_text(encoding="utf-8"))
    attractions = build(payload)
    built_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path.write_text(
        json.dumps(
            {
                "built_at": built_at,
                "attribution": ATTRIBUTION,
                "attractions": [a.model_dump(mode="json") for a in attractions],
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    counts: dict[str, list[int]] = {}
    for attraction in attractions:
        entry = counts.setdefault(attraction.kind_label, [0, 0])
        entry[0] += 1
        entry[1] += int(attraction.hours_known)
    return {
        "path": str(path),
        "built_at": built_at,
        "count": len(attractions),
        "kinds": {
            label: {"total": total, "with_hours": known}
            for label, (total, known) in sorted(counts.items(), key=lambda item: -item[1][0])
        },
        "attribution": ATTRIBUTION,
    }


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    parser = argparse.ArgumentParser(description="Miejsca stałe w Gdańsku z OpenStreetMap")
    parser.add_argument("--offline", action="store_true", help="przebuduj z zapisanej odpowiedzi Overpass")
    args = parser.parse_args()
    result = build_dataset(offline=args.offline)
    print(f"Miejsc: {result['count']} -> {result['path']}")
    for label, stats in result["kinds"].items():
        print(f"  {label:22} {stats['total']:4}  (z godzinami: {stats['with_hours']})")


if __name__ == "__main__":
    main()
