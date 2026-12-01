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
import re
from abc import abstractmethod
from datetime import date, datetime
from typing import Any

from pydantic import Field

from app.config import get_settings
from app.models.event import EventCreate
from app.scrapers.base import BaseScraper, ScraperItem, ScraperRunResult
from app.scrapers.common import WARSAW, PoliteClient, clean_text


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
        "image_url": sum(e.image_url is None for e in events),
    }


def last_date(event: ScrapedEvent) -> date | None:
    """Ostatni dzień wydarzenia wg źródła (koniec zakresu albo najpóźniejszy termin z listy)."""
    days = [d for d in [event.start_date, event.end_date] if d]
    days += [o.on_date for o in event.opening_hours if o.on_date]
    return max(days) if days else None


def is_past(event: ScrapedEvent, today: date) -> bool:
    """Zakończone wydarzenia nie trafiają ani do Labu, ani do bazy.

    Wydarzenie bez daty końca, które zaczęło się przed dziś, też uznajemy za zakończone —
    źródło nie mówi, że trwa (np. Trójmiasto.pl ma na liście imprezy sprzed miesięcy).
    """
    last = last_date(event)
    return last is not None and last < today


def geocode_queries(event: ScrapedEvent) -> list[str]:
    """Zapytania do geokodera z danych źródła: najpierw adres, potem nazwa miejsca."""
    def tidy(text: str | None) -> str | None:
        text = re.sub(r"\[[^\]]*\]|\([^)]*\)", "", text or "")  # "[wejście od ...]", "(parter)"
        return clean_text(text.replace("–", " ").replace("—", " "))

    queries = []
    address = tidy(event.location.address)
    if address:
        # Nominatim najlepiej rozumie "Ulica 12, Gdańsk" — bez "ul.", kodu i dzielnicy
        street = re.search(
            r"(?:ul\.|al\.|aleja|pl\.)?\s*([A-ZĄĆĘŁŃÓŚŹŻ0-9][\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ.\- ]*?[a-ząćęłńóśźż])\s+"
            r"(\d+[a-zA-Z]?(?:/\d+[a-zA-Z]?)?)\b",
            address,
        )
        if street:
            queries.append(f"{street.group(1).strip()} {street.group(2)}, Gdańsk")
        without_postal = clean_text(re.sub(r"\b\d{2}\s?[-–]\s?\d{3}\b", "", address))
        if without_postal:
            queries.append(without_postal if "Gdańsk" in without_postal else f"{without_postal}, Gdańsk")
    name = tidy(re.split(r",| i ", event.location.name or "")[0])
    if name:
        name = re.sub(r"^(NCK|GAK)\b\.?\s*[-–—]?\s*", "", name).strip() or name
    if name and len(name.split()) < 2:
        name = None  # jednowyrazowe nazwy ("Plama", "Gama") łatwo pomylić z czymś innym
    if name:
        queries.append(f"{name}, Gdańsk")
    return list(dict.fromkeys(queries))


async def geocode_events(events: list[ScrapedEvent], logs: list[str]) -> None:
    """Współrzędne dla wydarzeń w Gdańsku bez lat/lon (Nominatim, cache w geocode_cache.json)."""
    from app.services.geocoding import Geocoder, nominatim_client

    geocoder = Geocoder()
    found = missing = 0
    async with nominatim_client() as client:
        for event in events:
            if event.location.latitude is not None or (event.location.city or "") != "Gdańsk":
                continue
            for query in geocode_queries(event):
                results = await geocoder.search(client, query)
                if results:
                    event.location.latitude, event.location.longitude = results[0]["lat"], results[0]["lon"]
                    if event.raw is not None:
                        event.raw["geocoded_from"] = {"query": query, "match": results[0]["display_name"]}
                    found += 1
                    break
            else:
                missing += 1
    geocoder.save()
    logs.append(f"Geokodowanie: znaleziono {found}, brak {missing}, zapytań do Nominatim {geocoder.requests}")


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
        today = datetime.now(WARSAW).date()
        result = [e for e in unique.values() if not is_past(e, today)]
        if len(result) < len(unique):
            logs.append(f"Pominięto zakończone wydarzenia: {len(unique) - len(result)}")

        limit = params.get("limit")
        if isinstance(limit, int) and limit > 0:
            result = result[:limit]
        if params.get("geocode", True):
            await geocode_events(result, logs)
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
