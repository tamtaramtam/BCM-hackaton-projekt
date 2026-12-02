"""Trójmiasto.pl — imprezy (JSON-LD schema.org/Event na stronach listingu).

Listing: https://www.trojmiasto.pl/imprezy/?strona=N  (20 wydarzeń na stronę)

Pułapki:
- ``startDate`` ma zawsze godzinę 00:00 — prawdziwa godzina jest tylko w ``name`` ("godz. 20:00").
- Portal obejmuje Gdynię i Sopot — zostawiamy tylko Gdańsk.

Opis: JSON-LD z listingu ma tylko 150 znaków, więc pełny opis (lead + treść) bierzemy ze strony
wydarzenia (``#article-content``). Decyzja zespołu z 2026-12-02: opisy pobieramy mimo zastrzeżeń
praw autorskich portalu (wcześniej zapisywaliśmy tylko fakty + link). Pobieranie stron wydarzeń
można wyłączyć parametrem ``details=0``.
"""

from __future__ import annotations

import json
import re
from typing import Any

from bs4 import BeautifulSoup

from app.models.event import (
    AudienceTag,
    EventGenre,
    EventLocation,
    EventPrice,
    EventSpecification,
    EventType,
    OpeningHoursEntry,
)
from app.scrapers.common import (
    PoliteClient,
    clean_text,
    normalize_image_url,
    parse_price_text,
    split_iso_datetime,
    times_after_godz,
)
from app.scrapers.event_scraper import EventScraper, ScrapedEvent

LISTING_URL = "https://www.trojmiasto.pl/imprezy/"
SOURCE_NAME = "Trójmiasto.pl"
DEFAULT_PAGES = 40  # do końca listy (ok. 19 stron, 380 imprez)
MAX_PAGES = 60
# Pola JSON-LD pomijane w `raw` (opis trafia do pola description, nie dublujemy go w raw).
COPYRIGHTED_KEYS = ("description", "performer")
DESCRIPTION_MAX = 4000

# Kategoria z listingu (slug z URL /imprezy/<slug>/) -> EventType
CATEGORY_TO_TYPE: dict[str, EventType] = {
    "koncerty": EventType.KONCERT,
    "spektakle": EventType.SPEKTAKL,
    "film-kino": EventType.FILM,
    "sport-rekreacja": EventType.SPORT,
}
# Typy z listingu, które doprecyzowują kategorię (np. "wystawy, spotkania")
TYPE_TO_EVENT_TYPE: dict[str, EventType] = {
    "wystawa": EventType.WYSTAVA,
    "wernisaż": EventType.WYSTAVA,
    "spotkanie": EventType.SPOTKANIE,
    "wieczór literacki": EventType.SPOTKANIE,
    "warsztaty": EventType.WARSZTAT,
    "festiwal filmowy": EventType.FESTIWAL,
    "festiwal muzyczny": EventType.FESTIWAL,
    "spacer": EventType.SPACER,
}
TYPE_TO_GENRE: dict[str, EventGenre] = {
    "pop": EventGenre.POP,
    "jazz": EventGenre.JAZZ,
    "rock / punk": EventGenre.ROCK,
    "ciężkie brzmienia": EventGenre.ROCK,
    "hip-hop": EventGenre.HIPHOP,
    "muzyka poważna": EventGenre.KLASYCZNA,
    "muzyka chóralna": EventGenre.KLASYCZNA,
    "muzyka elektroniczna": EventGenre.ELEKTRONICZNA,
    "clubbing / disko": EventGenre.ELEKTRONICZNA,
    "folk / reggae / world": EventGenre.FOLK,
    "kabaret": EventGenre.KOMEDIA,
    "stand up": EventGenre.KOMEDIA,
    "poezja śpiewana": EventGenre.POEZJA,
    "teatr dla dzieci": EventGenre.DLA_DZIECI,
}


def imp_id(url: str | None) -> str | None:
    """Numer imprezy z URL: '...-imp604513.html' albo spektakle '...-s4122.html?imp=601805'."""
    match = re.search(r"imp=?(\d+)", url or "")
    return match.group(1) if match else None


def parse_listing_items(html: str) -> dict[str, dict[str, Any]]:
    """Karty z listingu (HTML) po numerze imprezy: kategoria, typy, cena, znacznik "dla dzieci".

    Cena z karty ("Wstęp wolny", "bilety 50 zł ulgowy 45 zł") jest dokładniejsza niż
    ``offers.price`` z JSON-LD (tam bywa jedna kwota z opłatą operatora albo brak).
    """
    soup = BeautifulSoup(html, "html.parser")
    items: dict[str, dict[str, Any]] = {}
    for item in soup.select("div.event__item[data-imp-id]"):
        category_link = item.select_one(".event__item__category a[href]")
        slug = None
        if category_link:
            slug = category_link["href"].rstrip("/").rsplit("/imprezy/", 1)[-1] or None
        price_text = None
        if price_el := item.select_one(".event__item__offers__price"):
            # Za "Kup bilet" jest lista biletów z tytułami — ucinamy, zostaje sama cena
            price_text = clean_text(price_el.get_text(" ").split("Kup bilet")[0])
        items[item["data-imp-id"]] = {
            "category": clean_text(category_link.get_text()) if category_link else None,
            "category_slug": slug,
            "types": [t for a in item.select(".event__item__types__link") if (t := clean_text(a.get_text()))],
            "price_text": price_text,
            "for_kids": item.select_one(".event__item__title__kids") is not None,
        }
    return items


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


def parse_event_description(html: str) -> str | None:
    """Pełny opis ze strony wydarzenia: lead + treść, akapity oddzielone pustą linią."""
    soup = BeautifulSoup(html, "html.parser")
    article = soup.select_one("#article-content")
    if article is None:
        return None
    for junk in article.select(".imp__textInfo, script, style, .tickets-online-article"):
        junk.decompose()
    for br in article.find_all("br"):
        br.replace_with("\n")
    parts: list[str] = []
    for block in article.select("p.lead, .text-contents"):
        for paragraph in re.split(r"\n\s*\n", block.get_text("")):
            lines = [line for raw in paragraph.split("\n") if (line := clean_text(raw))]
            if lines:
                parts.append("\n".join(lines))
    text = "\n\n".join(parts).strip()
    return text[:DESCRIPTION_MAX] or None


def _listing_description(node: dict[str, Any]) -> str | None:
    """Skrót z JSON-LD listingu (ucięty przez portal) — tylko gdy strony wydarzenia nie udało się pobrać."""
    text = clean_text(node.get("description"))
    if not text:
        return None
    return text if text.endswith((".", "!", "?")) else f"{text.rstrip('. ')}…"


def _clean_title(name: str, venue: str | None) -> str:
    """'Tytuł, Miejsce Gdańsk 5 grudnia 2026 (sobota), godz. 20:00' -> 'Tytuł'."""
    if venue:
        marker = f", {venue}"
        index = name.rfind(marker)
        if index > 0:
            return name[:index].strip()
    cut = re.sub(r",[^,]*\b\d{1,2} \w+ \d{4}\b.*$", "", name).strip()
    return cut or name


def _classify(info: dict[str, Any] | None) -> tuple[EventType, list[EventGenre], list[str]]:
    """Kategoria i typy z karty listingu -> (EventType, gatunki, tagi). Tylko mapowanie 1:1."""
    if not info:
        return EventType.INNE, [], []
    types = info.get("types") or []
    lowered = [t.lower() for t in types]
    event_type = CATEGORY_TO_TYPE.get(info.get("category_slug") or "")
    if event_type is None:
        event_type = next((TYPE_TO_EVENT_TYPE[t] for t in lowered if t in TYPE_TO_EVENT_TYPE), EventType.INNE)
    genres = list(dict.fromkeys(TYPE_TO_GENRE[t] for t in lowered if t in TYPE_TO_GENRE))
    tags = list(dict.fromkeys([c for c in [info.get("category")] if c] + types))
    return event_type, genres, tags


def _node_image(node: dict[str, Any], base_url: str) -> str | None:
    value = node.get("image")
    items = value if isinstance(value, list) else [value]
    for item in items:
        if isinstance(item, str) and (url := normalize_image_url(item, base_url)):
            return url
        if isinstance(item, dict):
            for key in ("url", "contentUrl"):
                if isinstance(item.get(key), str) and (url := normalize_image_url(item[key], base_url)):
                    return url
    return None


def map_trojmiasto_event(node: dict[str, Any], info: dict[str, Any] | None = None) -> ScrapedEvent | None:
    """JSON-LD (daty, miejsce) + opcjonalnie karta z listingu (kategoria, cena, "dla dzieci")."""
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
    ticket_url = None
    if info and info.get("price_text"):
        price_kwargs = parse_price_text(info["price_text"])
    elif isinstance(offers, dict) and isinstance(offers.get("price"), (int, float)) and offers["price"] > 0:
        price_kwargs = {"amount_min": float(offers["price"]), "is_free": False, "note": "cena z oferty biletowej"}
    if isinstance(offers, dict):
        ticket_url = clean_text(offers.get("url"))

    event_type, genres, tags = _classify(info)
    number = imp_id(url)
    organizer = node.get("organizer")
    times = times_after_godz(name)
    attendance = str(node.get("eventAttendanceMode") or "")
    is_online = (
        True
        if "OnlineEventAttendanceMode" in attendance
        else False
        if "OfflineEventAttendanceMode" in attendance
        else None
    )
    # Kilka godzin tego samego dnia (np. "godz. 17:00, 20:00") -> osobne terminy
    opening_hours = (
        [OpeningHoursEntry(on_date=start_date, opens_at=t) for t in times]
        if start_date and len(times) > 1
        else []
    )
    return ScrapedEvent(
        title=_clean_title(name, venue)[:300],
        description=_listing_description(node),  # pełny opis dociąga fetch_events ze strony wydarzenia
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
        specification=EventSpecification(event_type=event_type, genres=genres, tags=tags),
        audience=[AudienceTag.DZIECI] if info and info.get("for_kids") else [],
        organizer=clean_text(organizer.get("name")) if isinstance(organizer, dict) else None,
        source_name=SOURCE_NAME,
        source_url=url,
        external_id=f"imp{number}" if number else url,
        category=info.get("category") if info else None,
        ticket_url=ticket_url,
        image_url=_node_image(node, url),
        is_online=is_online,
        raw={
            **{k: v for k, v in node.items() if k not in COPYRIGHTED_KEYS},
            "listing": info,
        },
    )


class TrojmiastoScraper(EventScraper):
    id = "trojmiasto"
    name = "Trójmiasto.pl (JSON-LD)"
    source_name = SOURCE_NAME
    description = (
        "Imprezy z trojmiasto.pl (tylko Gdańsk) z pełnym opisem ze strony wydarzenia. "
        "Params: pages (domyślnie cała lista), details (1/0, domyślnie 1), limit, save, admin_token."
    )

    async def fetch_events(
        self, client: PoliteClient, params: dict[str, Any], logs: list[str]
    ) -> list[ScrapedEvent]:
        pages = max(1, min(int(params.get("pages", DEFAULT_PAGES)), MAX_PAGES))
        events: list[ScrapedEvent] = []
        seen_urls: set[str] = set()
        fetched = 0
        for page in range(1, pages + 1):
            query = {"strona": page} if page > 1 else None
            response = await client.get(LISTING_URL, params=query)
            nodes = [n for n in extract_jsonld_events(response.text) if n.get("url") not in seen_urls]
            if not nodes:
                break  # za ostatnią stroną serwis powtarza ostatnią — koniec listy
            fetched = page
            seen_urls.update(n.get("url") for n in nodes)
            items = parse_listing_items(response.text)
            for node in nodes:
                number = imp_id(node.get("url"))
                info = items.get(number) if number else None
                if event := map_trojmiasto_event(node, info):
                    events.append(event)
        logs.append(f"Trójmiasto: stron {fetched}, wydarzeń JSON-LD {len(seen_urls)}, w Gdańsku {len(events)}")

        if str(params.get("details", "1")).lower() not in {"0", "false", "no"}:
            limit = params.get("limit")
            targets = events[: int(limit)] if limit else events
            filled = 0
            for event in targets:
                try:
                    response = await client.get(str(event.source_url))
                except Exception as exc:  # noqa: BLE001 - brak opisu nie blokuje wydarzenia
                    logs.append(f"Trójmiasto: opis {event.source_url}: {exc.__class__.__name__}")
                    continue
                if description := parse_event_description(response.text):
                    event.description = description
                    filled += 1
            logs.append(f"Trójmiasto: pełny opis ze strony wydarzenia {filled}/{len(targets)}")
        return events
