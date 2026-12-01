"""Odczyt wydarzeń z Supabase (tabela ``events``) dla API aplikacji.

Czyta kluczem anon — RLS pozwala tylko na SELECT, więc API nie może nic zepsuć w bazie.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from app.config import get_settings
from app.models.event import Event

MAX_ROWS = 2000


def row_to_event(row: dict[str, Any]) -> Event:
    """Płaski wiersz tabeli events -> model Event (odwrotność event_store.event_to_row)."""
    return Event(
        id=row["id"],
        external_id=row.get("external_id"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
        title=row["title"],
        description=row.get("description"),
        start_date=row.get("start_date"),
        end_date=row.get("end_date"),
        duration_days=row.get("duration_days"),
        start_time=row.get("start_time"),
        end_time=row.get("end_time"),
        opening_hours=row.get("opening_hours") or [],
        schedule_missing=row.get("schedule_missing") or False,
        location={
            "name": row.get("location_name"),
            "address": row.get("location_address"),
            "district": row.get("location_district"),
            "city": row.get("location_city") or "Gdańsk",
            "latitude": row.get("location_latitude"),
            "longitude": row.get("location_longitude"),
            "raw": row.get("location_raw"),
        },
        price={
            "amount_min": row.get("price_amount_min"),
            "amount_max": row.get("price_amount_max"),
            "currency": row.get("price_currency") or "PLN",
            "is_free": row.get("price_is_free"),
            "missing": row.get("price_missing") or False,
            "note": row.get("price_note"),
        },
        specification={
            "event_type": row.get("event_type") or "inne",
            "genres": row.get("genres") or [],
            "tags": row.get("tags") or [],
        },
        audience=row.get("audience") or [],
        attractions=row.get("attractions") or [],
        organizer=row.get("organizer"),
        travel={
            "how_to_get": row.get("travel_how_to_get"),
            "parking": row.get("travel_parking"),
            "return_options": row.get("travel_return_options"),
            "public_transport_hint": row.get("travel_public_transport_hint"),
        },
        contact={"phone": row.get("contact_phone"), "email": row.get("contact_email")},
        external_ratings=row.get("external_ratings") or [],
        source_name=row["source_name"],
        source_url=row["source_url"],
        category=row.get("category"),
        indoor=row.get("indoor"),
        accessibility_notes=row.get("accessibility_notes"),
    )


class SupabaseEventRepository:
    def __init__(self, client: Any) -> None:
        self._client = client

    def list_active(self) -> list[Event]:
        result = (
            self._client.table("events")
            .select("*")
            .eq("is_active", True)
            .order("start_date")
            .limit(MAX_ROWS)
            .execute()
        )
        events = []
        for row in result.data or []:
            try:
                events.append(row_to_event(row))
            except Exception:  # noqa: BLE001 - jeden zepsuty wiersz nie blokuje listy
                continue
        return events


@lru_cache
def _anon_client() -> Any:
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_anon_key:
        raise RuntimeError("Brak SUPABASE_URL lub SUPABASE_ANON_KEY w backend/.env")
    from supabase import create_client

    return create_client(settings.supabase_url, settings.supabase_anon_key)


def get_event_repository() -> SupabaseEventRepository:
    """Zależność FastAPI — w testach podmieniana przez app.dependency_overrides."""
    return SupabaseEventRepository(_anon_client())
