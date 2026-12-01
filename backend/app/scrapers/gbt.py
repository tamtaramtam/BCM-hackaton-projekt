"""Gdańsk Bay Tech — kalendarz wydarzeń tech (publiczne JSON API).

API: https://gdanskbaytech.pl/kalendarz/api/events  (Swagger: /kalendarz/docs)
Uwaga: rekordy w GBT mają ``ai_processed=true`` (ich opisy częściowo przetworzyło AI),
dlatego zapisujemy to w ``raw`` i niczego z opisu nie wyciągamy na siłę.
"""

from __future__ import annotations

import re
from typing import Any

from pydantic import HttpUrl

from app.models.event import EventLocation, EventPrice, EventSpecification, EventType
from app.scrapers.common import PoliteClient, clean_text, normalize_image_url, split_iso_datetime
from app.scrapers.event_scraper import EventScraper, ScrapedEvent
from app.scrapers.link_preview import LinkPreview, RobotsCache, fetch_preview

API_URL = "https://gdanskbaytech.pl/kalendarz/api/events"
PAGE_SIZE = 100
MAX_PAGES = 10

# Kategorie GBT -> nasz EventType (mapowanie 1:1 z danych źródła, bez zgadywania).
CATEGORY_TO_TYPE: dict[str, EventType] = {
    "workshop": EventType.WARSZTAT,
    "meetup": EventType.SPOTKANIE,
    "conference": EventType.SPOTKANIE,
    "pitch": EventType.SPOTKANIE,
    "fair": EventType.FESTIWAL,
}

COST_TO_PRICE: dict[str, dict[str, Any]] = {
    "bezplatne": {"is_free": True},
    "platne": {"is_free": False, "note": "płatne (kwota nieznana)"},
}


def map_gbt_item(item: dict[str, Any]) -> ScrapedEvent | None:
    """Jeden rekord API -> ScrapedEvent. None = rekord pomijamy (nabór, brak tytułu/linku/miasta)."""
    if item.get("kind") != "event":
        return None
    title = clean_text(item.get("title"))
    url = item.get("url")
    city = clean_text(item.get("city"))
    if not title or not url or not city:
        return None

    start_date, start_time = split_iso_datetime(item.get("starts_at"))
    end_date, end_time = split_iso_datetime(item.get("ends_at"))
    all_day = bool(item.get("all_day"))
    if all_day:
        start_time = end_time = None

    categories = [c for c in item.get("categories") or [] if c]
    event_type = next((CATEGORY_TO_TYPE[c] for c in categories if c in CATEGORY_TO_TYPE), EventType.INNE)
    organizers = [o.get("name") for o in item.get("organizers") or [] if o.get("name")]
    tags = sorted({*categories, *(item.get("tags") or [])})
    city_l = city.lower()
    is_online = True if city_l == "online" or "online" in tags else False if "offline" in tags else None

    return ScrapedEvent(
        title=title[:300],
        description=clean_text(item.get("description")),
        start_date=start_date,
        end_date=end_date if end_date and start_date and end_date >= start_date else None,
        start_time=start_time,
        end_time=end_time,
        location=EventLocation(
            name=clean_text(item.get("venue_name")),
            city=city,
            raw=clean_text(item.get("venue_name")),
        ),
        price=EventPrice(**COST_TO_PRICE.get(item.get("cost") or "", {})),
        specification=EventSpecification(
            event_type=event_type,
            tags=tags,
        ),
        organizer=", ".join(organizers) or None,
        source_name="Gdańsk Bay Tech",
        source_url=url,
        external_id=str(item.get("id") or url),
        category=categories[0] if categories else None,
        registration_url=item.get("registration_url") or None,
        image_url=normalize_image_url(
            item.get("image_url") or item.get("image") or item.get("cover_url"),
            url,
        ),
        all_day=all_day,
        is_online=is_online,
        raw=item,
    )


class GdanskBayTechScraper(EventScraper):
    id = "gbt"
    name = "Gdańsk Bay Tech (API)"
    source_name = "Gdańsk Bay Tech"
    description = (
        "Wydarzenia tech/startup z publicznego API gdanskbaytech.pl. Pomija nabory grantowe. "
        "Brakujący adres/godzinę/cenę uzupełnia z JSON-LD strony wydarzenia (Meetup, Luma, PG…). "
        "Params: limit, enrich (domyślnie true), save, admin_token."
    )

    async def fetch_events(
        self, client: PoliteClient, params: dict[str, Any], logs: list[str]
    ) -> list[ScrapedEvent]:
        events: list[ScrapedEvent] = []
        skipped = 0
        offset = 0
        for _ in range(MAX_PAGES):
            response = await client.get(API_URL, params={"limit": PAGE_SIZE, "offset": offset})
            payload = response.json()
            items = payload.get("items") or []
            for item in items:
                event = map_gbt_item(item)
                if event is None:
                    skipped += 1
                else:
                    events.append(event)
            offset += len(items)
            total = payload.get("total") or 0
            if not items or offset >= total:
                break
        logs.append(f"GBT: rekordów {offset}, pominięto {skipped} (nabory / brak danych)")

        if params.get("enrich", True):
            limit = params.get("limit") if isinstance(params.get("limit"), int) else None
            await enrich_from_event_pages(client, events[:limit] if limit else events, logs)
        return events


def enrich_event(event: ScrapedEvent, preview: LinkPreview) -> list[str]:
    """Uzupełnia BRAKUJĄCE pola GBT danymi z JSON-LD strony wydarzenia (Meetup, Luma, PG…).

    Tylko JSON-LD (dane strukturalne), tylko puste pola i tylko gdy strona opisuje to samo
    wydarzenie (ta sama data, to samo miasto). Zwraca listę uzupełnionych pól.
    """
    found = preview.event
    if found is None or found.start_date is None or found.start_date != event.start_date:
        return []
    city = event.location.city or ""
    if found.locality and city and city.lower() not in found.locality.lower():
        return []  # strona mówi o innym mieście — nie mieszamy danych

    filled: list[str] = []
    if event.location.address is None and found.street:
        postal = found.postal_code
        if not (postal and re.fullmatch(r"\d{2}-\d{3}", postal) and postal not in found.street):
            postal = None  # kod już jest w ulicy albo pole zawiera coś innego niż kod
        event.location.address = " ".join(filter(None, [found.street, postal]))
        filled.append("location.address")
    if event.location.name is None and found.venue:
        event.location.name = found.venue
        filled.append("location.name")
    if event.start_time is None and found.start_time:
        event.start_time = found.start_time
        filled.append("start_time")
        if event.end_time is None and found.end_time and found.end_date == event.start_date:
            event.end_time = found.end_time
            filled.append("end_time")
    if event.price.missing and (found.price_min is not None or found.is_free):
        event.price = EventPrice(
            amount_min=found.price_min,
            amount_max=found.price_max,
            is_free=found.is_free,
            note="cena ze strony wydarzenia",
        )
        filled.append("price")
    if event.image_url is None and (img := normalize_image_url(preview.image, preview.final_url or preview.url)):
        event.image_url = HttpUrl(img)
        filled.append("image_url")
    if filled and event.raw is not None:
        event.raw["enriched_from"] = {"url": preview.final_url or preview.url, "source": "json-ld", "fields": filled}
    return filled


async def enrich_from_event_pages(client: PoliteClient, events: list[ScrapedEvent], logs: list[str]) -> None:
    robots = RobotsCache(client)
    enriched = blocked = no_jsonld = 0
    for event in events:
        if (
            event.location.address is not None
            and event.start_time is not None
            and not event.price.missing
            and event.image_url is not None
        ):
            continue
        preview = await fetch_preview(client, str(event.source_url), robots)
        if preview.blocked_by_robots:
            blocked += 1
        elif preview.event is None:
            if event.image_url is None and (img := normalize_image_url(preview.image, preview.final_url or preview.url)):
                event.image_url = HttpUrl(img)
                if event.raw is not None:
                    event.raw["enriched_from"] = {
                        "url": preview.final_url or preview.url,
                        "source": preview.sources.get("image") or "og",
                        "fields": ["image_url"],
                    }
                enriched += 1
            else:
                no_jsonld += 1
        elif enrich_event(event, preview):
            enriched += 1
    logs.append(
        f"GBT: uzupełniono ze stron wydarzeń {enriched}, bez JSON-LD/błąd {no_jsonld}, zablokowane przez robots.txt {blocked}"
    )
