"""Zapis wydarzeń ze scraperów do Supabase (tabela ``events``, migracje 002 + 003).

Pisze kluczem service_role (omija RLS) — używać tylko po stronie backendu.
Upsert po (source_name, external_id), więc ponowne uruchomienie aktualizuje rekordy.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from app.config import get_settings

if TYPE_CHECKING:
    from app.scrapers.event_scraper import ScrapedEvent

BATCH_SIZE = 200


def get_service_client() -> Any:
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError("Brak SUPABASE_URL lub SUPABASE_SERVICE_ROLE_KEY w backend/.env")
    from supabase import create_client

    return create_client(settings.supabase_url, settings.supabase_service_role_key)


def event_to_row(event: "ScrapedEvent", seen_at: str) -> dict[str, Any]:
    """Model -> płaski wiersz tabeli events.

    ``genres``, ``audience`` i ``event_type`` pochodzą wyłącznie ze źródła (np. "jazz" na Trójmiasto.pl).
    Wyniki AI powinny trafiać do osobnych kolumn (``ai_*``), bo ponowny scraping nadpisuje te pola.
    Celowo NIE wysyłamy ``external_ratings`` — tych scrapery nie znają.
    """
    data = event.model_dump(mode="json")
    location, price, spec = data["location"], data["price"], data["specification"]
    travel, contact = data["travel"], data["contact"]
    raw = dict(data["raw"]) if isinstance(data.get("raw"), dict) else data.get("raw")
    if data.get("image_url") and isinstance(raw, dict):
        raw.setdefault("image_url", data["image_url"])
    return {
        "title": data["title"],
        "description": data["description"],
        "start_date": data["start_date"],
        "end_date": data["end_date"],
        "duration_days": data["duration_days"],
        "start_time": data["start_time"],
        "end_time": data["end_time"],
        "opening_hours": data["opening_hours"],
        "schedule_missing": data["schedule_missing"],
        "location_name": location["name"],
        "location_address": location["address"],
        "location_district": location["district"],
        "location_city": location["city"],
        "location_latitude": location["latitude"],
        "location_longitude": location["longitude"],
        "location_raw": location["raw"],
        "price_amount_min": price["amount_min"],
        "price_amount_max": price["amount_max"],
        "price_currency": price["currency"],
        "price_is_free": price["is_free"],
        "price_missing": price["missing"],
        "price_note": price["note"],
        "event_type": spec["event_type"],
        "genres": spec["genres"],
        "tags": spec["tags"],
        "audience": data["audience"],
        "attractions": data["attractions"],
        "organizer": data["organizer"],
        "travel_how_to_get": travel["how_to_get"],
        "travel_parking": travel["parking"],
        "travel_return_options": travel["return_options"],
        "travel_public_transport_hint": travel["public_transport_hint"],
        "travel_missing": travel["missing"],
        "contact_phone": contact["phone"],
        "contact_email": contact["email"],
        "contact_missing": contact["missing"],
        "source_name": data["source_name"],
        "source_url": data["source_url"],
        "external_id": data["external_id"] or data["source_url"],
        "category": data["category"],
        "ticket_url": data.get("ticket_url"),
        "registration_url": data.get("registration_url"),
        "image_url": data.get("image_url"),
        "all_day": bool(data.get("all_day")),
        "is_online": data.get("is_online"),
        "indoor": data["indoor"],
        "accessibility_notes": data["accessibility_notes"],
        "raw": raw,
        "last_seen_at": seen_at,
        "is_active": True,
    }


def save_events(
    source_name: str,
    events: list["ScrapedEvent"],
    *,
    started_at: datetime | None = None,
    mark_missing_inactive: bool = True,
) -> dict[str, int]:
    """Upsert wydarzeń jednego źródła + log w ``scrape_runs``."""
    client = get_service_client()
    started_at = started_at or datetime.now(timezone.utc)
    seen_at = datetime.now(timezone.utc).isoformat()
    rows = [event_to_row(event, seen_at) for event in events]

    upserted = 0
    drop_image_col = False
    for i in range(0, len(rows), BATCH_SIZE):
        batch = rows[i : i + BATCH_SIZE]
        if drop_image_col:
            batch = [{k: v for k, v in row.items() if k != "image_url"} for row in batch]
        try:
            client.table("events").upsert(batch, on_conflict="source_name,external_id").execute()
        except Exception as exc:  # noqa: BLE001
            # Jeśli migracja 009_event_image_url.sql nie została jeszcze uruchomiona w Supabase,
            # nie blokujemy zapisu — URL zdjęcia jest zachowany również w `raw.image_url`.
            if not drop_image_col and "image_url" in str(exc):
                drop_image_col = True
                fallback = [{k: v for k, v in row.items() if k != "image_url"} for row in batch]
                client.table("events").upsert(fallback, on_conflict="source_name,external_id").execute()
            else:
                raise
        upserted += len(batch)

    deactivated = 0
    if mark_missing_inactive and rows:
        result = (
            client.table("events")
            .update({"is_active": False})
            .eq("source_name", source_name)
            .eq("is_active", True)
            .lt("last_seen_at", seen_at)
            .execute()
        )
        deactivated = len(result.data or [])

    stats = {"fetched": len(events), "upserted": upserted, "deactivated": deactivated}
    try:
        client.table("scrape_runs").insert(
            {
                "source_name": source_name,
                "started_at": started_at.isoformat(),
                "ok": True,
                **stats,
            }
        ).execute()
    except Exception:  # noqa: BLE001 - log przebiegu jest opcjonalny
        pass
    return stats
