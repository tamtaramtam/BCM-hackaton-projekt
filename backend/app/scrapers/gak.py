"""Gdański Archipelag Kultury — kalendarz wydarzeń (HTML).

Listing:  https://gak.gda.pl/kalendarz-wydarzen/?msc=MM-YYYY  (karty, daty BEZ roku)
Szczegóły: strona wydarzenia z polami data (z rokiem) / godzina / wstęp / adres / dla kogo
           oraz sekcją "Dostępność" (prawdziwe dane o barierach — do C3).
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any

from bs4 import BeautifulSoup, Tag

from app.models.event import (
    AudienceTag,
    EventLocation,
    EventPrice,
    EventSpecification,
    EventType,
    OpeningHoursEntry,
)
from app.scrapers.common import (
    WARSAW,
    PoliteClient,
    clean_text,
    infer_years,
    month_from_name,
    normalize_image_url,
    parse_price_text,
    parse_short_date,
    parse_times,
    recurring_weekdays,
)
from app.scrapers.event_scraper import EventScraper, ScrapedEvent

BASE_URL = "https://gak.gda.pl/kalendarz-wydarzen/"
SOURCE_NAME = "Gdański Archipelag Kultury"

CATEGORY_TO_TYPE: dict[str, EventType] = {
    "warsztat": EventType.WARSZTAT,
    "spotkanie": EventType.SPOTKANIE,
    "wystawa": EventType.WYSTAVA,
    "teatr": EventType.SPEKTAKL,
    "kino": EventType.FILM,
    "muzyka": EventType.KONCERT,
    "koncert": EventType.KONCERT,
    "festiwal": EventType.FESTIWAL,
    "spacer": EventType.SPACER,
    "sport": EventType.SPORT,
}

# Słowa z pola "dla kogo?" -> AudienceTag (tylko jawne określenia ze źródła).
AUDIENCE_WORDS: list[tuple[str, AudienceTag]] = [
    ("senior", AudienceTag.SENIORZY),
    ("famil", AudienceTag.RODZINY),
    ("rodzin", AudienceTag.RODZINY),
    ("dziec", AudienceTag.DZIECI),
    ("młodzież", AudienceTag.MLODZIEZ),
    ("mlodziez", AudienceTag.MLODZIEZ),
    ("dorośli", AudienceTag.DOROSLI),
    ("dorosli", AudienceTag.DOROSLI),
    ("wszyscy", AudienceTag.WSZYSCY),
    ("każdego", AudienceTag.WSZYSCY),
]


def month_params(today: date, months_ahead: int) -> list[tuple[int, int]]:
    result = []
    year, month = today.year, today.month
    for _ in range(months_ahead + 1):
        result.append((year, month))
        month += 1
        if month > 12:
            year, month = year + 1, 1
    return result


def _card_image(link: Tag, base_url: str) -> str | None:
    for img in link.select("img.gak-news-card__img, noscript img, img"):
        for attr in ("data-src", "src"):
            if url := normalize_image_url(img.get(attr), base_url):
                return url
    return None


def _detail_image(soup: BeautifulSoup, page_url: str, fallback: str | None = None) -> str | None:
    for attrs in ({"property": "og:image"}, {"name": "twitter:image"}):
        if (meta := soup.find("meta", attrs=attrs)) and (url := normalize_image_url(meta.get("content"), page_url)):
            return url
    if sharing := soup.select_one("img.gak-hidden-sharing"):
        for attr in ("data-src", "src"):
            if url := normalize_image_url(sharing.get(attr), page_url):
                return url
    if header := soup.select_one(".gak-event-header[style]"):
        if m := re.search(r"url\(\s*['\"]?([^'\")\s]+)['\"]?\s*\)", header.get("style", "")):
            if url := normalize_image_url(m.group(1), page_url):
                return url
    return normalize_image_url(fallback, page_url)


def parse_listing(html: str, year: int, month: int) -> list[dict[str, Any]]:
    """Karty z listingu miesiąca -> url, tytuł, kategoria, daty (z rokiem wnioskowanym z ?msc)."""
    soup = BeautifulSoup(html, "html.parser")
    cards = []
    for link in soup.select("a.gak-news-card__link[href]"):
        title_el = link.select_one(".gak-news-card-box__title")
        date_box = link.select_one(".gak-black-date")
        category_el = link.select_one("[class*='gak-news-category-color--']")
        category = None
        if category_el:
            for cls in category_el.get("class", []):
                if cls.startswith("gak-news-category-color--"):
                    category = cls.removeprefix("gak-news-category-color--")

        day_months: list[tuple[int, int]] = []
        is_range = False
        if date_box:
            # "-" = zakres od–do; "," = lista pojedynczych terminów (np. 1, 8, 15 grudnia)
            separators = {clean_text(s.get_text()) for s in date_box.select(".gak-date-separator")}
            is_range = "-" in separators or "–" in separators
            numbers = [n.get_text(strip=True) for n in date_box.select(".gak-black-date__number")]
            months = [month_from_name(m.get_text(strip=True)) for m in date_box.select(".gak-black-date__text")]
            for num, mon in zip(numbers, months):
                if num.isdigit() and mon:
                    day_months.append((int(num), mon))
        dates = infer_years(day_months, year, month) if day_months else None

        cards.append(
            {
                "url": link["href"],
                "title": clean_text(title_el.get_text()) if title_el else None,
                "short": clean_text(c.get_text()) if (c := link.select_one(".gak-news-card-box__short")) else None,
                "category": category,
                "is_range": is_range,
                "dates": dates,
                "image_url": _card_image(link, link["href"]),
            }
        )
    return cards


def _details(soup: BeautifulSoup) -> dict[str, str]:
    """Pola z nagłówka: data / godzina / wstęp / adres / dla kogo?"""
    fields: dict[str, str] = {}
    for element in soup.select(".gak-event-details__element"):
        paragraphs = element.find_all("p")
        if len(paragraphs) >= 2:
            label = clean_text(paragraphs[0].get_text()) or ""
            value = clean_text(paragraphs[1].get_text(" "))
            if value:
                fields[label.lower().rstrip("?:")] = value
    return fields


def _labeled_line(content: Tag, label: str) -> str | None:
    """'<strong>Gdzie:</strong> GAK. Gama, ul. ...<br/>' -> tekst po etykiecie."""
    for strong in content.find_all("strong"):
        if clean_text(strong.get_text()) and clean_text(strong.get_text()).lower().startswith(label.lower()):
            parts = []
            for sibling in strong.next_siblings:
                if isinstance(sibling, Tag) and sibling.name in {"br", "strong", "h2", "h3", "p"}:
                    if sibling.name == "strong" and not parts:
                        parts.append(sibling.get_text(" "))
                        continue
                    break
                parts.append(sibling.get_text(" ") if isinstance(sibling, Tag) else str(sibling))
            return clean_text("".join(parts))
    return None


def _labeled_links(content: Tag, labels: tuple[str, ...]) -> list[str]:
    """Linki <a href> ze wskazanej linii etykietowanej (np. 'Wstęp: ... <a href=...>FORMULARZ</a>')."""
    links: list[str] = []
    for strong in content.find_all("strong"):
        text = clean_text(strong.get_text())
        if not text or not any(text.lower().startswith(label.lower()) for label in labels):
            continue
        for sibling in strong.next_siblings:
            if isinstance(sibling, Tag) and sibling.name in {"br", "h2", "h3", "p"}:
                break
            if isinstance(sibling, Tag):
                anchors = [sibling] if sibling.name == "a" else sibling.find_all("a", href=True)
                for anchor in anchors:
                    href = clean_text(anchor.get("href"))
                    if href and href.startswith(("http://", "https://")) and href not in links:
                        links.append(href)
    return links


def _accessibility(soup: BeautifulSoup) -> str | None:
    """Sekcja 'Dostępność' — dosłowny tekst ze strony, nic nie dopisujemy."""
    for heading in soup.select(".gak-event-editable h2, .gak-event-editable h3, .gak-event-editable h4, .gak-event-editable p"):
        text = clean_text(heading.get_text())
        if not text or not text.lower().startswith("dostępność"):
            continue
        rest = text[len("dostępność"):].lstrip(" :")
        parts = [rest] if rest else []
        for sibling in heading.find_next_siblings():
            if sibling.name in {"h2", "h3", "h4"}:
                break
            sibling_text = clean_text(sibling.get_text(" "))
            if sibling_text:
                parts.append(sibling_text)
            if sibling.name in {"ul", "ol"}:
                break
        return clean_text(" ".join(parts))
    return None


def _audience(text: str | None) -> list[AudienceTag]:
    if not text:
        return []
    lowered = text.lower()
    tags: list[AudienceTag] = []
    for word, tag in AUDIENCE_WORDS:
        if word in lowered and tag not in tags:
            tags.append(tag)
    return tags


def parse_detail(html: str, card: dict[str, Any], today: date) -> ScrapedEvent | None:
    soup = BeautifulSoup(html, "html.parser")
    fields = _details(soup)
    content = soup.select_one(".gak-event-editable") or soup

    title = clean_text(h.get_text()) if (h := soup.select_one(".gak-event-header__text")) else card.get("title")
    if not title:
        return None

    card_dates: list[date] | None = card.get("dates")
    detail_start = parse_short_date(fields.get("data"))
    start_time, end_time = parse_times(fields.get("godzina"))

    start_date = detail_start or (card_dates[0] if card_dates else None)
    end_date = None
    opening_hours: list[OpeningHoursEntry] = []
    if card_dates and len(card_dates) > 1:
        if card.get("is_range"):
            end_date = card_dates[-1]
        else:
            # Lista pojedynczych terminów (np. 1, 8 i 15 grudnia) — każdy jako osobny wpis.
            upcoming = [d for d in card_dates if d >= today] or card_dates[-1:]
            opening_hours = [
                OpeningHoursEntry(on_date=d, opens_at=start_time, closes_at=end_time) for d in upcoming
            ]
            start_date = upcoming[0]
    if end_date and start_date and end_date < start_date:
        end_date = None

    gdzie = _labeled_line(content, "Gdzie")
    address = fields.get("adres")
    venue = clean_text(gdzie.split(",")[0]) if gdzie else None

    price_text = fields.get("wstęp") or _labeled_line(content, "Wstęp") or _labeled_line(content, "Bilety")
    price_kwargs = parse_price_text(price_text)
    action_links = _labeled_links(content, ("Wstęp", "Bilety", "Zapisy"))
    registration_url = None
    ticket_url = None
    for href in action_links:
        lowered_href = href.lower()
        if any(word in lowered_href for word in ("bilet", "evenea", "going", "ebilet", "kupbilecik", "ticket")):
            ticket_url = ticket_url or href
        elif any(word in lowered_href for word in ("form", "zapis", "rejestrac", "docs.google")):
            registration_url = registration_url or href
        elif price_kwargs.get("is_free") is True:
            registration_url = registration_url or href
        else:
            ticket_url = ticket_url or href
    audience_text = fields.get("dla kogo") or _labeled_line(content, "Dla kogo")
    category = card.get("category") or (
        clean_text(c.get_text()) if (c := soup.select_one(".gak-event-category")) else None
    )
    paragraphs = [clean_text(p.get_text(" ")) for p in content.find_all("p")]
    body = [p for p in paragraphs if p and not re.match(r"^(Kiedy|Gdzie|Dla kogo|Wstęp|Bilety)\s*:", p)]
    description = " ".join(body)[:2000] if body else card.get("short")
    kiedy = _labeled_line(content, "Kiedy")

    if start_time is None and kiedy:
        # pole "godzina" bywa puste, a godzina jest w "Kiedy: ... godz. 17:00"
        start_time, end_time = parse_times(kiedy[kiedy.find("godz"):]) if "godz" in kiedy else (None, None)

    if end_date:
        godzina = fields.get("godzina") or ""
        if "wernisaż" in godzina.lower():
            # "wernisaż 18:00" to godzina otwarcia wystawy (jeden dzień), nie godziny codzienne
            if start_time:
                opening_hours.append(OpeningHoursEntry(on_date=start_date, opens_at=start_time, note="wernisaż"))
            start_time = end_time = None
        # Cykl w zakresie dat: dni tygodnia tylko z jawnego zapisu w źródle
        # ("środy 15:30", "każdy poniedziałek", "w każdą środę"). Bez tego -> sam zakres.
        for weekday in recurring_weekdays(godzina, kiedy, description):
            opening_hours.append(OpeningHoursEntry(weekday=weekday, opens_at=start_time, closes_at=end_time))

    return ScrapedEvent(
        title=title[:300],
        description=description,
        start_date=start_date,
        end_date=end_date,
        start_time=start_time,
        end_time=end_time,
        opening_hours=opening_hours,
        # GAK to sieć domów kultury miasta Gdańska — wszystkie placówki są w Gdańsku.
        location=EventLocation(name=venue, address=address, city="Gdańsk", raw=gdzie or address),
        price=EventPrice(**price_kwargs),
        specification=EventSpecification(
            event_type=CATEGORY_TO_TYPE.get(category or "", EventType.INNE),
            tags=[category] if category else [],
        ),
        audience=_audience(audience_text),
        organizer=SOURCE_NAME,
        source_name=SOURCE_NAME,
        source_url=card["url"],
        external_id=card["url"],
        category=category,
        ticket_url=ticket_url,
        registration_url=registration_url,
        image_url=_detail_image(soup, card["url"], card.get("image_url")),
        accessibility_notes=_accessibility(soup),
        raw={
            "card": {**card, "dates": [d.isoformat() for d in card_dates] if card_dates else None},
            "details": fields,
            "kiedy": kiedy,
            "gdzie": gdzie,
            "dla_kogo": audience_text,
        },
    )


class GakScraper(EventScraper):
    id = "gak"
    name = "Gdański Archipelag Kultury (HTML)"
    source_name = SOURCE_NAME
    description = (
        "Kalendarz gak.gda.pl: listing miesięcy + strony szczegółów (godzina, wstęp, adres, dostępność). "
        "Params: months_ahead (domyślnie 2), limit, save, admin_token."
    )

    async def fetch_events(
        self, client: PoliteClient, params: dict[str, Any], logs: list[str]
    ) -> list[ScrapedEvent]:
        today = datetime.now(WARSAW).date()
        months_ahead = int(params.get("months_ahead", 2))
        limit = params.get("limit") if isinstance(params.get("limit"), int) else None

        cards: dict[str, dict[str, Any]] = {}
        for year, month in month_params(today, months_ahead):
            response = await client.get(BASE_URL, params={"msc": f"{month:02d}-{year}"})
            month_cards = parse_listing(response.text, year, month)
            logs.append(f"GAK {month:02d}-{year}: kart {len(month_cards)}")
            for card in month_cards:
                cards.setdefault(card["url"], card)

        # Wydarzenia już zakończone pomijamy (karty bywają z poprzednich miesięcy).
        upcoming = [c for c in cards.values() if not c["dates"] or max(c["dates"]) >= today]
        logs.append(f"GAK: unikalnych kart {len(cards)}, aktualnych {len(upcoming)}")
        if limit:
            upcoming = upcoming[:limit]

        events: list[ScrapedEvent] = []
        for card in upcoming:
            try:
                response = await client.get(card["url"])
                event = parse_detail(response.text, card, today)
            except Exception as exc:  # noqa: BLE001 - jedna zepsuta strona nie blokuje reszty
                logs.append(f"Błąd szczegółów {card['url']}: {exc}")
                continue
            if event:
                events.append(event)
        return events
