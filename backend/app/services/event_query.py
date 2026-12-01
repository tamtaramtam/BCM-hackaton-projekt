"""Wyszukiwanie wydarzeń dla GET /api/events.

Zasada: filtr nigdy nie "zgaduje". Jeśli źródło nie podało godziny / ceny / odbiorców,
wydarzenie NIE jest odrzucane (frontend pokaże "brak danych") — chyba że ``strict=True``.
Filtry pozytywne (``free``, ``accessible``) wymagają danych potwierdzonych w źródle.

Filtrowanie robimy w Pythonie na aktywnych wydarzeniach (to kilkaset rekordów),
dzięki czemu logika jest prosta i testowalna bez bazy.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, time, timedelta
from math import atan2, cos, radians, sin, sqrt
from typing import Any, Protocol

from app.models.event import AudienceTag, Event, EventType


@dataclass
class EventFilters:
    date_from: date
    date_to: date
    time_from: time | None = None
    time_to: time | None = None
    max_price: float | None = None
    free_only: bool = False
    types: list[EventType] = field(default_factory=list)
    audience: list[AudienceTag] = field(default_factory=list)
    sources: list[str] = field(default_factory=list)
    city: str | None = None
    q: str | None = None
    accessible_only: bool = False
    strict: bool = False
    latitude: float | None = None
    longitude: float | None = None
    radius_km: float | None = None


class EventRepository(Protocol):
    def list_active(self) -> list[Event]: ...


def _weekdays(event: Event) -> set[int]:
    return {o.weekday for o in event.opening_hours if o.weekday is not None}


def schedule_precision(event: Event) -> str:
    """Jak dokładnie źródło podaje termin.

    - ``exact``  — konkretny dzień albo lista dni,
    - ``weekly`` — zakres dat + jawne dni tygodnia ("środy 15:30"),
    - ``range``  — tylko zakres dat (np. wystawa, cykl bez podanych dni) — sprawdź w źródle.
    """
    if event.end_date and event.start_date and event.end_date > event.start_date:
        return "weekly" if _weekdays(event) else "range"
    return "exact"


def matching_dates(event: Event, date_from: date, date_to: date) -> list[date]:
    """Dni z zakresu [date_from, date_to], w które wydarzenie się odbywa (wg źródła)."""
    if event.start_date is None:
        return []  # brak terminu w źródle — nie wiemy, czy to "dziś"
    end = event.end_date or event.start_date
    precision = schedule_precision(event)

    if precision == "exact":
        occurrences = [o.on_date for o in event.opening_hours if o.on_date]
        if occurrences:
            return sorted({d for d in occurrences if date_from <= d <= date_to})

    first, last = max(event.start_date, date_from), min(end, date_to)
    if first > last:
        return []
    if precision == "weekly":
        weekdays = _weekdays(event)
        days = []
        day = first
        while day <= last:
            if day.weekday() in weekdays:
                days.append(day)
            day += timedelta(days=1)
        return days
    return [first]


def _event_times(event: Event, days: list[date]) -> list[tuple[time | None, time | None]]:
    """Przedziały godzin (start, koniec) w pasujących dniach."""
    day_weekdays = {d.weekday() for d in days}
    on_days = [
        (o.opens_at, o.closes_at)
        for o in event.opening_hours
        if o.opens_at and o.note is None and (o.on_date in days or o.weekday in day_weekdays)
    ]
    if on_days:
        return on_days
    return [(event.start_time, event.end_time)]


def _time_ok(event: Event, days: list[date], f: EventFilters) -> bool:
    if f.time_from is None and f.time_to is None:
        return True
    window_from = f.time_from or time(0, 0)
    window_to = f.time_to or time(23, 59)
    for start, end in _event_times(event, days):
        if start is None:
            if not f.strict:
                return True  # godzina nieznana -> pokazujemy z "brak danych"
            continue
        if end is not None and end > start:
            if start <= window_to and end >= window_from:
                return True
        elif window_from <= start <= window_to:
            return True
    return False


def _price_ok(event: Event, f: EventFilters) -> bool:
    price = event.price
    if f.free_only:
        return price.is_free is True
    if f.max_price is None:
        return True
    if price.is_free is True:
        return True
    if price.amount_min is not None:
        return price.amount_min <= f.max_price
    return not f.strict  # cena nieznana


def _location_ok(event: Event, f: EventFilters) -> bool:
    if f.latitude is None or f.longitude is None or f.radius_km is None:
        return True

    latitude = event.location.latitude
    longitude = event.location.longitude
    if latitude is None or longitude is None:
        return False

    latitude_delta = radians(latitude - f.latitude)
    longitude_delta = radians(longitude - f.longitude)
    haversine = (
        sin(latitude_delta / 2) ** 2
        + cos(radians(f.latitude))
        * cos(radians(latitude))
        * sin(longitude_delta / 2) ** 2
    )
    distance_km = 6371 * 2 * atan2(sqrt(haversine), sqrt(1 - haversine))
    return distance_km <= f.radius_km


def _text_ok(event: Event, q: str) -> bool:
    haystack = " ".join(
        filter(
            None,
            [
                event.title,
                event.description,
                event.location.name,
                event.organizer,
                event.category,
                " ".join(event.specification.tags),
            ],
        )
    ).lower()
    return all(word in haystack for word in q.lower().split())


def matches(event: Event, f: EventFilters) -> list[date] | None:
    """Pasujące dni albo None, gdy wydarzenie odpada."""
    days = matching_dates(event, f.date_from, f.date_to)
    if not days:
        return None
    if f.strict and schedule_precision(event) == "range":
        return None  # źródło podaje tylko zakres dat — nie wiemy, czy akurat w ten dzień
    if f.city and (event.location.city or "").casefold() != f.city.casefold():
        return None
    if f.sources and event.source_name not in f.sources:
        return None
    if f.types and event.specification.event_type not in f.types:
        return None
    if f.audience:
        if event.audience:
            if not set(event.audience) & set(f.audience):
                return None
        elif f.strict:
            return None
    if f.accessible_only and not event.accessibility_notes:
        return None
    if f.q and not _text_ok(event, f.q):
        return None
    if not _price_ok(event, f) or not _time_ok(event, days, f) or not _location_ok(event, f):
        return None
    return days


def search_events(
    events: list[Event],
    f: EventFilters,
    *,
    sort: str = "date_asc",
) -> list[tuple[Event, list[date]]]:
    found = [(e, days) for e in events if (days := matches(e, f)) is not None]
    descending = sort == "date_desc"

    def sort_key(item: tuple[Event, list[date]]) -> tuple[Any, ...]:
        event, days = item
        start = _event_times(event, days)[0][0]
        day_key = days[0].toordinal()
        if descending:
            day_key = -day_key
        # W obrębie dnia: najpierw z godziną (rosnąco), potem bez godziny, potem tytuł.
        return (day_key, start is None, start or time(0, 0), event.title.lower())

    return sorted(found, key=sort_key)
