"""Podgląd linku: podstawowe informacje o wydarzeniu z dowolnego URL.

Kolejność (od najlepszego źródła):
1. JSON-LD ``schema.org/Event`` (też MusicEvent, EducationEvent…) — data, godzina, miejsce, adres, cena,
2. Open Graph (``og:title``, ``og:description``, ``og:image``) — tylko tytuł, opis, obrazek,
3. ``<title>`` i ``<meta name="description">`` — plan awaryjny.

Fakty (data, godzina, adres, cena) bierzemy WYŁĄCZNIE z JSON-LD. OG i meta nie mają dat ani cen,
więc niczego z nich nie "wyciągamy" — brak w JSON-LD = brak danych.
Przed pobraniem sprawdzamy robots.txt danej strony.
"""

from __future__ import annotations

import json
from datetime import date, time
from typing import Any, Iterator
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

from bs4 import BeautifulSoup
from pydantic import BaseModel, Field

from app.scrapers.base import BaseScraper, ScraperItem, ScraperRunResult
from app.scrapers.common import USER_AGENT, PoliteClient, clean_text, split_iso_datetime


class PreviewEvent(BaseModel):
    """Dane wydarzenia z JSON-LD — każde pole może być None (brak w źródle)."""

    name: str | None = None
    start_date: date | None = None
    start_time: time | None = None
    end_date: date | None = None
    end_time: time | None = None
    venue: str | None = None
    street: str | None = None
    postal_code: str | None = None
    locality: str | None = None
    online: bool = False
    price_min: float | None = None
    price_max: float | None = None
    currency: str | None = None
    is_free: bool | None = None


class LinkPreview(BaseModel):
    url: str
    final_url: str | None = None
    title: str | None = None
    description: str | None = None
    image: str | None = None
    site_name: str | None = None
    event: PreviewEvent | None = None
    sources: dict[str, str] = Field(default_factory=dict, description="pole -> json-ld / og / meta / title")
    blocked_by_robots: bool = False
    error: str | None = None


# --- JSON-LD ------------------------------------------------------------------


def _types(node: dict[str, Any]) -> list[str]:
    value = node.get("@type")
    return [str(t) for t in (value if isinstance(value, list) else [value]) if t]


def _walk(data: Any) -> Iterator[dict[str, Any]]:
    if isinstance(data, list):
        for item in data:
            yield from _walk(item)
    elif isinstance(data, dict):
        yield data
        if "@graph" in data:
            yield from _walk(data["@graph"])


def jsonld_nodes(soup: BeautifulSoup) -> list[dict[str, Any]]:
    nodes: list[dict[str, Any]] = []
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.string or "")
        except (json.JSONDecodeError, TypeError):
            continue
        nodes.extend(_walk(data))
    return nodes


def _first_place(location: Any) -> dict[str, Any] | None:
    for node in location if isinstance(location, list) else [location]:
        if isinstance(node, dict) and "Place" in _types(node):
            return node
    return None


def _number(value: Any) -> float | None:
    try:
        number = float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        return None
    return number if number >= 0 else None


def parse_event_node(node: dict[str, Any]) -> PreviewEvent:
    start_date, start_time = split_iso_datetime(node.get("startDate"))
    end_date, end_time = split_iso_datetime(node.get("endDate"))
    event = PreviewEvent(
        name=clean_text(node.get("name")),
        start_date=start_date,
        start_time=start_time,
        end_date=end_date,
        end_time=end_time,
    )

    location = node.get("location")
    locations = location if isinstance(location, list) else [location]
    event.online = any(isinstance(l, dict) and "VirtualLocation" in _types(l) for l in locations) or (
        "OnlineEventAttendanceMode" in str(node.get("eventAttendanceMode") or "")
    )
    if place := _first_place(location):
        event.venue = clean_text(place.get("name"))
        address = place.get("address")
        if isinstance(address, dict):
            event.street = clean_text(address.get("streetAddress"))
            event.postal_code = clean_text(address.get("postalCode"))
            event.locality = clean_text(address.get("addressLocality"))
        elif isinstance(address, str):
            event.street = clean_text(address)

    offers = node.get("offers")
    prices = [
        p
        for offer in (offers if isinstance(offers, list) else [offers])
        if isinstance(offer, dict)
        for p in [_number(offer.get("price")), _number(offer.get("lowPrice")), _number(offer.get("highPrice"))]
        if p is not None and p > 0  # cena 0 bywa "nie podano" — nie traktujemy jej jako "darmowe"
    ]
    if prices:
        event.price_min, event.price_max, event.is_free = min(prices), max(prices), False
        first = offers[0] if isinstance(offers, list) else offers
        event.currency = clean_text(first.get("priceCurrency")) if isinstance(first, dict) else None
    elif node.get("isAccessibleForFree") in (True, "true", "True"):
        event.is_free = True
    return event


# --- całość -------------------------------------------------------------------


def _jsonld_image(node: dict[str, Any] | None) -> str | None:
    if not node:
        return None
    value = node.get("image")
    items = value if isinstance(value, list) else [value]
    for item in items:
        if isinstance(item, str) and (url := clean_text(item)):
            return url
        if isinstance(item, dict):
            for key in ("url", "contentUrl"):
                if isinstance(item.get(key), str) and (url := clean_text(item[key])):
                    return url
    return None


def _meta(soup: BeautifulSoup, **attrs: str) -> str | None:
    tag = soup.find("meta", attrs=attrs)
    return clean_text(tag.get("content")) if tag else None


def extract_preview(html: str, url: str) -> LinkPreview:
    soup = BeautifulSoup(html, "html.parser")
    preview = LinkPreview(url=url)
    nodes = jsonld_nodes(soup)
    event_node = next((n for n in nodes if any(t.endswith("Event") for t in _types(n))), None)

    candidates: dict[str, list[tuple[str, str | None]]] = {
        "title": [
            ("json-ld", clean_text(event_node.get("name")) if event_node else None),
            ("og", _meta(soup, property="og:title")),
            ("title", clean_text(soup.title.get_text()) if soup.title else None),
        ],
        "description": [
            ("json-ld", clean_text(event_node.get("description")) if event_node else None),
            ("og", _meta(soup, property="og:description")),
            ("meta", _meta(soup, name="description")),
        ],
        "image": [
            ("json-ld", _jsonld_image(event_node)),
            ("og", _meta(soup, property="og:image")),
            ("meta", _meta(soup, name="twitter:image")),
        ],
        "site_name": [("og", _meta(soup, property="og:site_name"))],
    }
    for field, options in candidates.items():
        for source, value in options:
            if value:
                setattr(preview, field, urljoin(url, value) if field == "image" else value)
                preview.sources[field] = source
                break

    if event_node is not None:
        preview.event = parse_event_node(event_node)
        preview.sources["event"] = "json-ld"
    return preview


class RobotsCache:
    """robots.txt per host — nie pobieramy stron, których właściciel sobie nie życzy."""

    def __init__(self, client: PoliteClient) -> None:
        self._client = client
        self._parsers: dict[str, RobotFileParser] = {}

    async def allowed(self, url: str) -> bool:
        parsed = urlparse(url)
        host = f"{parsed.scheme}://{parsed.netloc}"
        if host not in self._parsers:
            parser = RobotFileParser()
            try:
                response = await self._client.get(f"{host}/robots.txt")
                parser.parse(response.text.splitlines())
            except Exception:  # noqa: BLE001 - brak robots.txt (404) = brak ograniczeń
                parser.parse([])
            self._parsers[host] = parser
        return self._parsers[host].can_fetch(USER_AGENT, url)


async def fetch_preview(client: PoliteClient, url: str, robots: RobotsCache | None = None) -> LinkPreview:
    if urlparse(url).scheme not in {"http", "https"}:
        return LinkPreview(url=url, error="URL musi zaczynać się od http:// lub https://")
    robots = robots or RobotsCache(client)
    if not await robots.allowed(url):
        return LinkPreview(url=url, blocked_by_robots=True, error="robots.txt nie pozwala na pobranie")
    try:
        response = await client.get(url)
    except Exception as exc:  # noqa: BLE001
        return LinkPreview(url=url, error=str(exc) or exc.__class__.__name__)
    preview = extract_preview(response.text, str(response.url))
    preview.url, preview.final_url = url, str(response.url)
    return preview


class LinkPreviewScraper(BaseScraper):
    id = "link_preview"
    name = "Podgląd linku (JSON-LD / Open Graph)"
    description = (
        'Dowolny URL wydarzenia -> tytuł, opis, obrazek (Open Graph) i — jeśli strona ma JSON-LD Event — '
        'data, godzina, miejsce, adres, cena. Params: {"url": "https://..."}.'
    )

    async def run(self, params: dict[str, Any] | None = None) -> ScraperRunResult:
        started = self._started()
        url = str((params or {}).get("url") or "").strip()
        if not url:
            return self._finish(started_at=started, items=[], logs=['Podaj params: {"url": "https://..."}'],
                                ok=False, error="Brak URL")
        async with PoliteClient() as client:
            preview = await fetch_preview(client, url)
        logs = [f"Źródła pól: {preview.sources or 'brak'}"]
        if preview.event is None and not preview.error:
            logs.append("Brak JSON-LD Event — daty, godziny i ceny: brak danych")
        item = ScraperItem(
            title=preview.title or url,
            source_url=preview.final_url or url,
            data=preview.model_dump(mode="json"),
        )
        return self._finish(
            started_at=started, items=[] if preview.error else [item], logs=logs,
            ok=preview.error is None, error=preview.error,
        )
