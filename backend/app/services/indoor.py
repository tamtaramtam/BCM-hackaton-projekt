"""Czy wydarzenie jest pod dachem — deterministyczne reguły z danych źródła (plan B na deszcz).

Zwracamy (True / False / None, uzasadnienie). None = brak danych. Nic nie zapisujemy w bazie —
wynik jest tylko w odpowiedzi API, zawsze z uzasadnieniem (np. "miejsce: teatr").
Kolejność: jawna informacja ze źródła > słowa o plenerze > miejsce > typ wydarzenia.
"""

from __future__ import annotations

import re

from app.models.event import Event, EventType

OUTDOOR_WORDS = [
    "plener", "w plenerze", "na świeżym powietrzu", "park", "molo", "plaża", "plaży", "skatepark",
    "bulwar", "nabrzeże", "na zewnątrz", "spacer", "bieg", "rajd", "jarmark", "stadion",
]
STRICTLY_OUTDOOR_PLACES = ["molo", "plaża", "plaży", "skatepark", "stadion", "bulwar"]
INDOOR_PLACES = [
    "park naukowo", "park technologiczny",
    "teatr", "kino", "filharmonia", "opera", "muzeum", "galeria", "biblioteka", "dom kultury",
    "ratusz", "aula", "hala", "arena", "klub", "centrum św. jana", "sala", "ecs",
    "gak", "nck", "projektornia", "dom sztuki", "stacja orunia", "scena muzyczna", "plama", "winda", "gama",
    "politechnika", "uniwersytet", "wydział", "kościół", "dwór artusa",
]
INDOOR_TYPES = {
    EventType.SPEKTAKL: "spektakl",
    EventType.FILM: "film / kino",
    EventType.WYSTAVA: "wystawa",
}


def _has(words: list[str], text: str) -> str | None:
    for word in words:
        if re.search(rf"\b{re.escape(word)}\b", text):
            return word
    return None


def classify(event: Event) -> tuple[bool | None, str]:
    if event.indoor is not None:
        return event.indoor, "źródło"

    place = " ".join(filter(None, [event.location.name, event.location.raw, event.location.address])).lower()
    title = " ".join(filter(None, [event.title, " ".join(event.specification.tags)])).lower()

    if word := _has(OUTDOOR_WORDS, title):
        return False, f"w tytule/tagach: „{word}”"
    if event.specification.event_type == EventType.SPACER:
        return False, "typ: spacer"
    if word := _has(STRICTLY_OUTDOOR_PLACES, place):
        return False, f"miejsce: {word}"
    if word := _has(INDOOR_PLACES, place):
        return True, f"miejsce: {word}"
    if word := _has(OUTDOOR_WORDS, place):
        return False, f"miejsce: {word}"
    if event.specification.event_type in INDOOR_TYPES:
        return True, f"typ: {INDOOR_TYPES[event.specification.event_type]}"
    return None, "brak danych"
