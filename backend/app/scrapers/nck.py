"""Nadbałtyckie Centrum Kultury — kalendarium (HTML, Drupal).

Listing:   https://www.nck.org.pl/pl/kalendarium?page=N  (15 kart, malejąco po dacie, z archiwum)
Szczegóły: data z rokiem (.c-event--full__date), linie "Termin: / Miejsce wydarzenia: / Wstęp: /
           Udogodnienia:" w treści oraz osobna notka o dostępności.

Uwaga: linki "Dodaj do kalendarza Google" mają przypadkowe godziny (np. 19:48:20) —
nie używamy ich. Godziny bierzemy wyłącznie z linii "Termin:".
"""

from __future__ import annotations

import re
from datetime import date, datetime, time
from typing import Any

from bs4 import BeautifulSoup, Tag

from app.models.event import (
    EventContact,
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
    normalize_image_url,
    parse_price_text,
    parse_short_dates,
    times_after_godz,
)
from app.scrapers.event_scraper import EventScraper, ScrapedEvent

BASE_URL = "https://www.nck.org.pl"
LISTING_URL = f"{BASE_URL}/pl/kalendarium"
SOURCE_NAME = "Nadbałtyckie Centrum Kultury"
MAX_PAGES = 6

TAG_TO_TYPE: dict[str, EventType] = {
    "koncerty": EventType.KONCERT,
    "spotkania": EventType.SPOTKANIE,
    "wystawy": EventType.WYSTAVA,
    "festiwal": EventType.FESTIWAL,
    "festiwale": EventType.FESTIWAL,
    "warsztaty": EventType.WARSZTAT,
    "spektakle": EventType.SPEKTAKL,
    "teatr": EventType.SPEKTAKL,
    "film": EventType.FILM,
    "kino": EventType.FILM,
    "spacery": EventType.SPACER,
}

LABELS = ("Termin", "Miejsce wydarzenia", "Wstęp", "Udogodnienia", "Cykl", "Organizator projektu")
_LABEL_RE = re.compile(rf"^({'|'.join(LABELS)})\s*:\s*(.*)$", re.I)
_TIME_RANGE_RE = re.compile(r"\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*[–—-]\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b")


def card_end_date(text: str | None) -> date | None:
    """Data końca z karty listingu — tylko do odfiltrowania archiwum.

    '29/12/2026' | '09-13/12/2026' | '04.12-24.01/2026' (rok = rok startu, koniec może być w kolejnym).
    Nierozpoznany format -> None (karta zostaje, decyduje strona szczegółów).
    """
    if not text:
        return None
    text = text.strip()
    try:
        if m := re.fullmatch(r"(\d{1,2})\.(\d{1,2})-(\d{1,2})\.(\d{1,2})/(\d{4})", text):
            d1, m1, d2, m2, year = (int(g) for g in m.groups())
            return date(year if (m2, d2) >= (m1, d1) else year + 1, m2, d2)
        if m := re.fullmatch(r"(\d{1,2})-(\d{1,2})/(\d{1,2})/(\d{4})", text):
            _, d2, month, year = (int(g) for g in m.groups())
            return date(year, month, d2)
        if m := re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", text):
            day, month, year = (int(g) for g in m.groups())
            return date(year, month, day)
    except ValueError:
        return None
    return None


def _listing_image(article: Tag) -> str | None:
    for img in article.select(".c-event--teaser__image img, img"):
        for attr in ("data-src", "src"):
            if url := normalize_image_url(img.get(attr), BASE_URL):
                return url
    return None


def _detail_image(soup: BeautifulSoup, page_url: str, fallback: str | None = None) -> str | None:
    for attrs in ({"property": "og:image"}, {"name": "twitter:image"}):
        if (meta := soup.find("meta", attrs=attrs)) and (url := normalize_image_url(meta.get("content"), page_url)):
            return url
    for img in soup.select("img.image-style-header, .c-event--full__image img, .field--name-field-image img"):
        for attr in ("data-src", "src"):
            if url := normalize_image_url(img.get(attr), page_url):
                return url
    return normalize_image_url(fallback, page_url)


def parse_listing(html: str) -> list[dict[str, Any]]:
    soup = BeautifulSoup(html, "html.parser")
    cards = []
    for article in soup.select("article.c-event--teaser"):
        link = article.select_one("h2 a[href]")
        if not link:
            continue
        date_text = clean_text(d.get_text()) if (d := article.select_one(".c-event--teaser__date")) else None
        cards.append(
            {
                "url": BASE_URL + link["href"] if link["href"].startswith("/") else link["href"],
                "title": clean_text(link.get_text()),
                "date_text": date_text,
                "end_date": card_end_date(date_text),
                "tags": [t for li in article.select(".c-event--teaser__tags li") if (t := clean_text(li.get_text()))],
                "place": clean_text(p.get_text()) if (p := article.select_one(".c-event--teaser__place")) else None,
                "image_url": _listing_image(article),
            }
        )
    return cards


def _body_lines(body: Tag) -> list[str]:
    """Treść jako linie: <br> i akapity rozdzielają linie."""
    for br in body.find_all("br"):
        br.replace_with("\n")
    lines: list[str] = []
    for block in body.find_all(["p", "h2", "h3", "h4", "h5", "li"]):
        for line in block.get_text("").split("\n"):
            if text := clean_text(line):
                lines.append(text)
    return lines


def _schedule(termin: str | None, start: date | None, end: date | None):
    """Godziny z linii 'Termin:'.

    '11:00–12:30' -> zakres; 'godz. 18:00 i 20:00' -> kilka seansów (osobne terminy,
    ale tylko dla wydarzenia jednodniowego — dla wielodniowych nie wymyślamy grafiku).
    """
    if not termin:
        return None, None, []
    if m := _TIME_RANGE_RE.search(termin):
        h1, m1, h2, m2 = (int(g) for g in m.groups())
        return time(h1, m1), time(h2, m2), []
    times = times_after_godz(termin)
    if not times:
        return None, None, []
    occurrences = []
    if len(times) > 1 and start and (end is None or end == start):
        occurrences = [OpeningHoursEntry(on_date=start, opens_at=t) for t in times]
    return times[0], None, occurrences


# Adresy obiektów NCK ze strony kontaktowej NCK (https://www.nck.org.pl/pl/kontakt, sprawdzone 2026-12-01).
# Używane tylko, gdy "Miejsce wydarzenia" wskazuje dokładnie jeden z tych obiektów.
NCK_VENUE_ADDRESSES = {
    "ratusz staromiejski": "ul. Korzenna 33/35, 80-851 Gdańsk",
    "centrum św. jana": "ul. Świętojańska 50, 80-840 Gdańsk",
}


def venue_address(place: str | None) -> str | None:
    if not place:
        return None
    lowered = place.lower()
    matches = {address for venue, address in NCK_VENUE_ADDRESSES.items() if venue in lowered}
    return matches.pop() if len(matches) == 1 else None  # dwa obiekty naraz -> nie wybieramy


def _is_in_gdansk(place: str | None) -> bool:
    """Miejsca NCK ("NCK – Centrum św. Jana", "NCK – Ratusz Staromiejski") są w Gdańsku.

    Inne miejsca tylko gdy źródło wprost pisze o Gdańsku (np. wystawy objazdowe w Ustce odpadają).
    """
    if not place:
        return False
    return bool(re.match(r"^NCK\b", place)) or "Gdańsk" in place or "Gdańsku" in place


def parse_detail(html: str, card: dict[str, Any], today: date) -> ScrapedEvent | None:
    soup = BeautifulSoup(html, "html.parser")
    title = clean_text(h.get_text()) if (h := soup.select_one("h1")) else card.get("title")
    if not title:
        return None

    dates = parse_short_dates(d.get_text(" ") if (d := soup.select_one(".c-event--full__date")) else None)
    start_date = dates[0] if dates else None
    end_date = dates[-1] if len(dates) > 1 and dates[-1] > dates[0] else None
    if (end_date or start_date) and (end_date or start_date) < today:
        return None  # wydarzenie już minęło

    fields: dict[str, str] = {}
    description_lines: list[str] = []
    body = soup.select_one(".c-event--full__desc .field--name-body")
    if body is not None:
        for line in _body_lines(body):
            if m := _LABEL_RE.match(line):
                label = m.group(1).capitalize()
                fields.setdefault(label, clean_text(m.group(2)) or "")
            elif line != "Wydarzenie zewnętrzne":
                description_lines.append(line)

    place = fields.get("Miejsce wydarzenia") or card.get("place")
    if not _is_in_gdansk(place):
        return None

    tags = [t for li in soup.select(".c-event--full__tags li") if (t := clean_text(li.get_text()))] or card.get("tags", [])
    if (cykl := fields.get("Cykl")) and cykl not in tags:
        tags.append(cykl)
    if body is not None and "Wydarzenie zewnętrzne" in body.get_text():
        tags.append("Wydarzenie zewnętrzne")
    tags = list(dict.fromkeys(tags))  # bez duplikatów, kolejność zachowana

    price_raw = fields.get("Wstęp")
    price_kwargs = parse_price_text(price_raw)
    if "amount_min" not in price_kwargs and "is_free" not in price_kwargs:
        lowered = [t.lower() for t in tags]
        if "wydarzenia bezpłatne" in lowered:
            price_kwargs["is_free"] = True
        elif "wydarzenia płatne" in lowered:
            price_kwargs["is_free"] = False

    contact_email = None
    ticket_url = None
    registration_url = None
    if price_raw:
        if email_match := re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", price_raw):
            contact_email = email_match.group(0)
        if url_match := re.search(r"\b(?:https?://|www\.)[^\s,;)]+", price_raw, re.I):
            found_url = url_match.group(0).rstrip(".,;:")
            found_url = found_url if found_url.lower().startswith(("http://", "https://")) else f"https://{found_url}"
            if "zapis" in price_raw.lower():
                registration_url = found_url
            else:
                ticket_url = found_url

    start_time, end_time, occurrences = _schedule(fields.get("Termin"), start_date, end_date)

    accessibility_parts = []
    if udogodnienia := fields.get("Udogodnienia"):
        accessibility_parts.append(f"Udogodnienia: {udogodnienia}")
    if note := soup.select_one(".field--name-field-accessibility-note"):
        if note_text := clean_text(note.get_text(" ")):
            accessibility_parts.append(note_text)

    event_type = next((TAG_TO_TYPE[t.lower()] for t in tags if t.lower() in TAG_TO_TYPE), EventType.INNE)
    match = re.search(r"/wydarzenie/(\d+)", card["url"])

    return ScrapedEvent(
        title=title[:300],
        description=" ".join(description_lines)[:2000] or None,
        start_date=start_date,
        end_date=end_date,
        start_time=start_time,
        end_time=end_time,
        opening_hours=occurrences,
        location=EventLocation(name=place, address=venue_address(place), city="Gdańsk", raw=place),
        price=EventPrice(**price_kwargs),
        specification=EventSpecification(event_type=event_type, tags=tags),
        organizer=fields.get("Organizator projektu") or SOURCE_NAME,
        contact=EventContact(email=contact_email),
        source_name=SOURCE_NAME,
        source_url=card["url"],
        external_id=match.group(1) if match else card["url"],
        category=next((t for t in tags if not t.lower().startswith("wydarzenia ")), None),
        ticket_url=ticket_url,
        registration_url=registration_url,
        image_url=_detail_image(soup, card["url"], card.get("image_url")),
        accessibility_notes=" ".join(accessibility_parts) or None,
        raw={
            "card": {**card, "end_date": card["end_date"].isoformat() if card.get("end_date") else None},
            "date": [d.isoformat() for d in dates],
            "fields": fields,
        },
    )


class NckScraper(EventScraper):
    id = "nck"
    name = "Nadbałtyckie Centrum Kultury (HTML)"
    source_name = SOURCE_NAME
    description = (
        "Kalendarium nck.org.pl: listing + strony szczegółów (termin, wstęp, udogodnienia, dostępność). "
        "Tylko wydarzenia w Gdańsku. Params: limit, save, admin_token."
    )

    async def fetch_events(
        self, client: PoliteClient, params: dict[str, Any], logs: list[str]
    ) -> list[ScrapedEvent]:
        today = datetime.now(WARSAW).date()
        limit = params.get("limit") if isinstance(params.get("limit"), int) else None

        upcoming: list[dict[str, Any]] = []
        for page in range(MAX_PAGES):
            response = await client.get(LISTING_URL, params={"page": page} if page else None)
            cards = parse_listing(response.text)
            current = [c for c in cards if c["end_date"] is None or c["end_date"] >= today]
            logs.append(f"NCK strona {page}: kart {len(cards)}, aktualnych {len(current)}")
            upcoming.extend(current)
            if not cards or not current or (limit and len(upcoming) >= limit):
                break

        if limit:
            upcoming = upcoming[:limit]

        events: list[ScrapedEvent] = []
        skipped = 0
        for card in upcoming:
            try:
                response = await client.get(card["url"])
                event = parse_detail(response.text, card, today)
            except Exception as exc:  # noqa: BLE001
                logs.append(f"Błąd szczegółów {card['url']}: {exc}")
                continue
            if event is None:
                skipped += 1
            else:
                events.append(event)
        logs.append(f"NCK: pominięto {skipped} (poza Gdańskiem / już minęły)")
        return events
