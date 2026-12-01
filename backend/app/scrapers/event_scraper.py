"""Baza dla scraperów prawdziwych źródeł wydarzeń.

Scraper zwraca listę ``ScrapedEvent`` (= ``EventCreate`` + surowy rekord ze źródła).
Działa w Scraper Labie jak każdy inny scraper, a z ``params.save = true``
zapisuje wynik do Supabase (tabela ``events``).

Parametry (wszystkie opcjonalne):
- ``limit``        – maks. liczba wydarzeń (szybki test w Labie)
- ``save``         – zapisz do Supabase
- ``admin_token``  – wymagany do zapisu, jeśli w .env ustawiono ADMIN_TOKEN
"""

from __future__ import annotations

import json
from abc import abstractmethod
from typing import Any

from pydantic import Field

from app.config import get_settings
from app.models.event import EventCreate
from app.scrapers.base import BaseScraper, ScraperItem, ScraperRunResult
from app.scrapers.common import PoliteClient


class ScrapedEvent(EventCreate):
    """Wydarzenie ze scrapera + oryginalny rekord ze źródła (do wglądu / obrony przed jury)."""

    raw: dict[str, Any] | None = Field(default=None, description="Surowe dane ze źródła")


def missing_stats(events: list[ScrapedEvent]) -> dict[str, int]:
    """Ile rekordów nie ma danego pola w źródle — szybka kontrola jakości."""
    return {
        "start_date": sum(e.start_date is None for e in events),
        "start_time": sum(e.start_time is None for e in events),
        "price": sum(e.price.missing for e in events),
        "location_address": sum(e.location.address is None for e in events),
        "accessibility_notes": sum(e.accessibility_notes is None for e in events),
    }


class EventScraper(BaseScraper):
    source_name: str
    save_allowed: bool = True
    save_blocked_reason: str | None = None

    @abstractmethod
    async def fetch_events(
        self, client: PoliteClient, params: dict[str, Any], logs: list[str]
    ) -> list[ScrapedEvent]:
        raise NotImplementedError

    async def collect(self, params: dict[str, Any] | None = None) -> tuple[list[ScrapedEvent], list[str]]:
        params = params or {}
        logs: list[str] = []
        async with PoliteClient() as client:
            events = await self.fetch_events(client, params, logs)
            logs.append(f"Żądań HTTP: {client.request_count}")

        unique: dict[str, ScrapedEvent] = {}
        for event in events:
            key = event.external_id or str(event.source_url)
            if key in unique:
                logs.append(f"Duplikat pominięty: {key}")
                continue
            unique[key] = event
        result = list(unique.values())

        limit = params.get("limit")
        if isinstance(limit, int) and limit > 0:
            result = result[:limit]
        return result, logs

    async def run(self, params: dict[str, Any] | None = None) -> ScraperRunResult:
        started = self._started()
        params = params or {}
        try:
            events, logs = await self.collect(params)
        except Exception as exc:  # noqa: BLE001 - wynik ma trafić do Labu, nie wywalić API
            return self._finish(
                started_at=started,
                items=[],
                logs=[f"Błąd: {exc!r}"],
                ok=False,
                error=str(exc) or exc.__class__.__name__,
            )

        meta: dict[str, Any] = {"source_name": self.source_name, "missing": missing_stats(events)}
        logs.append(f"Wydarzeń: {len(events)}")

        if params.get("save"):
            meta["save"] = self._save(events, params, started, logs)

        items = [
            ScraperItem(
                title=event.title,
                source_url=str(event.source_url),
                data=event.model_dump(mode="json", exclude={"raw"}),
                raw_excerpt=json.dumps(event.raw, ensure_ascii=False)[:600] if event.raw else None,
            )
            for event in events
        ]
        return self._finish(started_at=started, items=items, logs=logs, meta=meta)

    def _save(
        self, events: list[ScrapedEvent], params: dict[str, Any], started: Any, logs: list[str]
    ) -> dict[str, Any]:
        if not self.save_allowed:
            reason = self.save_blocked_reason or "zapis wyłączony dla tego źródła"
            logs.append(f"Nie zapisano: {reason}")
            return {"saved": False, "reason": reason}

        settings = get_settings()
        if settings.admin_token and params.get("admin_token") != settings.admin_token:
            logs.append("Nie zapisano: zły lub brak admin_token")
            return {"saved": False, "reason": "admin_token"}

        from app.services.event_store import save_events

        # Pełny przebieg (bez limit) może oznaczyć zniknięte wydarzenia jako nieaktywne.
        full_run = not params.get("limit")
        try:
            stats = save_events(self.source_name, events, started_at=started, mark_missing_inactive=full_run)
        except Exception as exc:  # noqa: BLE001
            logs.append(f"Błąd zapisu do Supabase: {exc}")
            return {"saved": False, "reason": str(exc)}
        logs.append(f"Zapisano w Supabase: {stats}")
        return {"saved": True, **stats}
