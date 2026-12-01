"""Gdańsk Bay Tech — kalendarz wydarzeń tech (publiczne JSON API).

API: https://gdanskbaytech.pl/kalendarz/api/events  (Swagger: /kalendarz/docs)
Uwaga: rekordy w GBT mają ``ai_processed=true`` (ich opisy częściowo przetworzyło AI),
dlatego zapisujemy to w ``raw`` i niczego z opisu nie wyciągamy na siłę.
"""

from __future__ import annotations

from typing import Any

from app.models.event import EventLocation, EventPrice, EventSpecification, EventType
from app.scrapers.common import PoliteClient, clean_text, split_iso_datetime
from app.scrapers.event_scraper import EventScraper, ScrapedEvent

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
        "Params: limit, save, admin_token."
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
        return events
