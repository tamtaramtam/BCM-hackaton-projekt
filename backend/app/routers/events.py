from datetime import date, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from app.models.event import AudienceTag, Event, EventType
from app.models.event_labels import AUDIENCE_LABELS, EVENT_GENRE_LABELS, EVENT_TYPE_LABELS
from app.scrapers.common import WARSAW
from app.services.accessibility import analyze_notes
from app.services.event_query import EventFilters, EventRepository, schedule_precision, search_events
from app.services.indoor import classify
from app.services.reservation import analyze_event_reservation

router = APIRouter(prefix="/api/events", tags=["events"])

MAX_RANGE_DAYS = 31


def _repository() -> EventRepository:
    from app.services.event_repository import get_event_repository

    try:
        return get_event_repository()
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def date_display(event: Event, days: list[date]) -> dict[str, object]:
    """Data do pokazania w UI zamiast surowego start_date.

    Wydarzenie trwające (np. wystawa od 19.11 do 24.01) ma start_date w przeszłości —
    to fakt ze źródła, ale w UI powinno być "trwa do 24.01", a nie "19.11".
    """
    ongoing = bool(event.start_date and days and event.start_date < days[0])
    if ongoing and event.end_date:
        label = f"trwa do {event.end_date:%d.%m.%Y}"
    elif event.end_date and event.start_date and event.end_date > event.start_date:
        label = f"{event.start_date:%d.%m} – {event.end_date:%d.%m.%Y}"
    elif days:
        label = f"{days[0]:%d.%m.%Y}"
    else:
        label = "brak daty"
    return {"next_date": days[0].isoformat() if days else None, "ongoing": ongoing, "date_label": label}


def _serialize_event(event: Event, days: list[date]) -> dict[str, object]:
    indoor, basis = classify(event)
    return {
        **event.model_dump(mode="json"),
        "indoor": indoor,
        "indoor_basis": basis,
        "accessibility": analyze_notes(event.accessibility_notes, event.source_name),
        "reservation": analyze_event_reservation(event),
        "matching_dates": [d.isoformat() for d in days],
        "schedule_precision": schedule_precision(event),
        **date_display(event, days),
    }


@router.get("/")
@router.get("")
def list_events(
    repo: Annotated[EventRepository, Depends(_repository)],
    date_from: Annotated[date | None, Query(alias="date", description="Dzień (domyślnie dziś, Europe/Warsaw)")] = None,
    date_to: Annotated[date | None, Query(description="Koniec zakresu, np. 'w tym tygodniu'")] = None,
    time_from: Annotated[time | None, Query(description="Wolny czas od, np. 12:00")] = None,
    time_to: Annotated[time | None, Query(description="Wolny czas do, np. 20:00")] = None,
    max_price: Annotated[float | None, Query(ge=0, description="Budżet w zł (darmowe zawsze pasują)")] = None,
    free: Annotated[bool, Query(description="Tylko potwierdzone jako bezpłatne")] = False,
    event_type: Annotated[list[EventType], Query(alias="type")] = [],  # noqa: B006
    audience: Annotated[list[AudienceTag], Query()] = [],  # noqa: B006
    source: Annotated[list[str], Query(description="Nazwa źródła, np. 'Gdański Archipelag Kultury'")] = [],  # noqa: B006
    city: Annotated[str | None, Query(description="Domyślnie Gdańsk; pusty = wszystkie")] = "Gdańsk",
    q: Annotated[str | None, Query(description="Szukaj w tytule, opisie, miejscu, tagach")] = None,
    accessible: Annotated[bool, Query(description="Tylko z informacją o dostępności w źródle")] = False,
    step_free: Annotated[bool, Query(description="Tylko potwierdzone bez schodów / z podjazdem / na parterze")] = False,
    hearing_loop: Annotated[bool, Query(description="Tylko potwierdzone z pętlą indukcyjną w źródle")] = False,
    accessible_toilet: Annotated[bool, Query(description="Tylko potwierdzone z toaletą dla OzN w źródle")] = False,
    strict: Annotated[bool, Query(description="Odrzuć wydarzenia z brakiem danych w filtrowanym polu")] = False,
    sort: Annotated[
        str,
        Query(description="Sortowanie: date_asc (domyślnie) albo date_desc"),
    ] = "date_asc",
    limit: Annotated[
        int | None,
        Query(ge=1, le=500, description="Domyślnie wszystkie; podaj, jeśli chcesz stronicować"),
    ] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> dict[str, object]:
    """Wydarzenia na dany dzień / zakres z filtrami pod pytanie "co mogę dziś zrobić?".

    Brak danych w źródle (godzina, cena, odbiorcy) nie wyklucza wydarzenia, chyba że ``strict=true``.
    """
    day = date_from or datetime.now(WARSAW).date()
    end = date_to or day
    if end < day:
        raise HTTPException(status_code=422, detail="date_to nie może być wcześniej niż date")
    if (end - day) > timedelta(days=MAX_RANGE_DAYS):
        raise HTTPException(status_code=422, detail=f"Zakres maks. {MAX_RANGE_DAYS} dni")
    if sort not in {"date_asc", "date_desc"}:
        raise HTTPException(status_code=422, detail="sort musi być date_asc albo date_desc")

    filters = EventFilters(
        date_from=day,
        date_to=end,
        time_from=time_from,
        time_to=time_to,
        max_price=max_price,
        free_only=free,
        types=event_type,
        audience=audience,
        sources=source,
        city=city or None,
        q=q,
        accessible_only=accessible,
        step_free_only=step_free,
        hearing_loop_only=hearing_loop,
        accessible_toilet_only=accessible_toilet,
        strict=strict,
    )
    found = search_events(repo.list_active(), filters, sort=sort)
    page = found[offset : offset + limit] if limit else found[offset:]
    return {
        "date": day.isoformat(),
        "date_to": end.isoformat(),
        "total": len(found),
        "count": len(page),
        "limit": limit,
        "offset": offset,
        "sort": sort,
        "events": [
            _serialize_event(event, days)
            for event, days in page
        ],
    }


@router.get("/schema")
def events_schema() -> dict[str, object]:
    return {
        "fields": [
            "title",
            "description",
            "start_date",
            "end_date",
            "duration_days",
            "opening_hours",
            "location",
            "price",
            "specification",
            "audience",
            "attractions",
            "organizer",
            "travel",
            "contact",
            "external_ratings",
            "app_rating",
            "source_name",
            "source_url",
            "ticket_url",
            "registration_url",
            "image_url",
            "all_day",
            "is_online",
        ],
        "rules": {
            "no_invented_data": True,
            "missing_from_source": "Ustaw null / missing=true — nie domyślaj ceny, godzin ani udogodnień.",
            "source_url_required": True,
        },
        "event_types": [
            {"value": key.value, "label": label} for key, label in EVENT_TYPE_LABELS.items()
        ],
        "genres": [
            {"value": key.value, "label": label} for key, label in EVENT_GENRE_LABELS.items()
        ],
        "audience": [
            {"value": key.value, "label": label} for key, label in AUDIENCE_LABELS.items()
        ],
    }
