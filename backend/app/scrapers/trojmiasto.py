"""Trójmiasto.pl — imprezy (JSON-LD schema.org/Event na stronach listingu).

Listing: https://www.trojmiasto.pl/imprezy/?strona=N  (20 wydarzeń na stronę)

Pułapki:
- ``startDate`` ma zawsze godzinę 00:00 — prawdziwa godzina jest tylko w ``name`` ("godz. 20:00").
- Portal obejmuje Gdynię i Sopot — zostawiamy tylko Gdańsk.
- Komercyjny portal: ZAPIS do bazy wyłączony, dopóki zespół nie sprawdzi regulaminu.
"""

from __future__ import annotations

import json
import re
from typing import Any

from bs4 import BeautifulSoup

from app.models.event import EventLocation, EventPrice, OpeningHoursEntry
from app.scrapers.common import PoliteClient, clean_text, split_iso_datetime, times_after_godz
from app.scrapers.event_scraper import EventScraper, ScrapedEvent

LISTING_URL = "https://www.trojmiasto.pl/imprezy/"
SOURCE_NAME = "Trójmiasto.pl"
DEFAULT_PAGES = 5
MAX_PAGES = 15


def extract_jsonld_events(html: str) -> list[dict[str, Any]]:
    soup = BeautifulSoup(html, "html.parser")
    events: list[dict[str, Any]] = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or "")
        except (json.JSONDecodeError, TypeError):
            continue
        for node in data if isinstance(data, list) else [data]:
            if isinstance(node, dict) and node.get("@type") == "Event":
                events.append(node)
    return events


def _clean_title(name: str, venue: str | None) -> str:
    """'Tytuł, Miejsce Gdańsk 5 grudnia 2026 (sobota), godz. 20:00' -> 'Tytuł'."""
    if venue:
        marker = f", {venue}"
        index = name.rfind(marker)
        if index > 0:
            return name[:index].strip()
    cut = re.sub(r",[^,]*\b\d{1,2} \w+ \d{4}\b.*$", "", name).strip()
    return cut or name


def map_trojmiasto_event(node: dict[str, Any]) -> ScrapedEvent | None:
    name = clean_text(node.get("name"))
    url = node.get("url")
    if not name or not url:
        return None

    location = node.get("location")
    venue = address = postal = locality = None
    if isinstance(location, dict):
        venue = clean_text(location.get("name"))
        addr = location.get("address")
        if isinstance(addr, dict):
            address = clean_text(addr.get("streetAddress"))
            postal = clean_text(addr.get("postalCode"))
            locality = clean_text(addr.get("addressLocality"))
        elif isinstance(addr, str):
            address = clean_text(addr)
    elif isinstance(location, str):
        address = clean_text(location)

    place_text = " ".join(filter(None, [address, locality]))
    if "Gdańsk" not in place_text:
        return None  # Gdynia / Sopot / brak miejsca

    # "Fundacja Palma, Gdańsk, Jaśkowa Dolina 4/11" -> ulica to ostatnia część
    street = address.split(",")[-1].strip() if address and "," in address else address
    start_date, _midnight = split_iso_datetime(node.get("startDate"))
    end_date, _ = split_iso_datetime(node.get("endDate"))

    offers = node.get("offers")
    price_kwargs: dict[str, Any] = {}
    if isinstance(offers, dict) and isinstance(offers.get("price"), (int, float)) and offers["price"] > 0:
        price_kwargs = {"amount_min": float(offers["price"]), "is_free": False, "note": "cena z oferty biletowej"}

    match = re.search(r"imp(\d+)", url)
    organizer = node.get("organizer")
    times = times_after_godz(name)
    # Kilka godzin tego samego dnia (np. "godz. 17:00, 20:00") -> osobne terminy
    opening_hours = (
        [OpeningHoursEntry(on_date=start_date, opens_at=t) for t in times]
        if start_date and len(times) > 1
        else []
    )
    return ScrapedEvent(
        title=_clean_title(name, venue)[:300],
        description=clean_text(node.get("description")),
        start_date=start_date,
        end_date=end_date if end_date and start_date and end_date >= start_date else None,
        start_time=times[0] if times else None,
        opening_hours=opening_hours,
        location=EventLocation(
            name=venue,
            address=" ".join(filter(None, [street, postal])) or None,
            city="Gdańsk",
            raw=address,
        ),
        price=EventPrice(**price_kwargs),
        organizer=clean_text(organizer.get("name")) if isinstance(organizer, dict) else None,
        source_name=SOURCE_NAME,
        source_url=url,
        external_id=f"imp{match.group(1)}" if match else url,
        raw=node,
    )


class TrojmiastoScraper(EventScraper):
    id = "trojmiasto"
    name = "Trójmiasto.pl (JSON-LD) — tylko podgląd"
    source_name = SOURCE_NAME
    save_allowed = False
    save_blocked_reason = "zapis wyłączony do czasu sprawdzenia regulaminu trojmiasto.pl"
    description = (
        "Imprezy z trojmiasto.pl (tylko Gdańsk). Zapis do bazy WYŁĄCZONY do czasu sprawdzenia "
        "regulaminu serwisu. Params: pages (domyślnie 5), limit."
    )

    async def fetch_events(
        self, client: PoliteClient, params: dict[str, Any], logs: list[str]
    ) -> list[ScrapedEvent]:
        pages = max(1, min(int(params.get("pages", DEFAULT_PAGES)), MAX_PAGES))
        events: list[ScrapedEvent] = []
        seen = 0
        for page in range(1, pages + 1):
            query = {"strona": page} if page > 1 else None
            response = await client.get(LISTING_URL, params=query)
            nodes = extract_jsonld_events(response.text)
            seen += len(nodes)
            if not nodes:
                break
            events.extend(e for node in nodes if (e := map_trojmiasto_event(node)))
        logs.append(f"Trójmiasto: stron {pages}, wydarzeń JSON-LD {seen}, w Gdańsku {len(events)}")
        return events
