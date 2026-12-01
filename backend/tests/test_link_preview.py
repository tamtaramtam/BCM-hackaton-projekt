"""Podgląd linku (JSON-LD -> Open Graph -> meta) i uzupełnianie GBT — na syntetycznym HTML."""

import json
from datetime import date, time
from pathlib import Path

from app.scrapers.gbt import enrich_event, map_gbt_item
from app.scrapers.link_preview import extract_preview

FIXTURES = Path(__file__).parent / "fixtures"


def page(*, jsonld: object | None = None, og: dict | None = None, title: str | None = None, desc: str | None = None) -> str:
    head = []
    if title:
        head.append(f"<title>{title}</title>")
    if desc:
        head.append(f'<meta name="description" content="{desc}">')
    for key, value in (og or {}).items():
        head.append(f'<meta property="og:{key}" content="{value}">')
    if jsonld is not None:
        head.append(f'<script type="application/ld+json">{json.dumps(jsonld, ensure_ascii=False)}</script>')
    return f"<html><head>{''.join(head)}</head><body></body></html>"


MEETUP_LIKE = {
    "@context": "https://schema.org",
    "@graph": [
        {"@type": "Organization", "name": "Grupa testowa"},
        {
            "@type": "SocialEvent",
            "name": "Spotkanie testowe",
            "startDate": "2026-12-01T17:30:00+01:00",
            "endDate": "2026-12-01T21:00:00+01:00",
            "location": {
                "@type": "Place",
                "name": "Sala testowa",
                "address": {"@type": "PostalAddress", "streetAddress": "ul. Testowa 1", "postalCode": "80-001", "addressLocality": "Gdańsk"},
            },
            "offers": {"@type": "Offer", "price": "25", "priceCurrency": "PLN"},
        },
    ],
}


def test_jsonld_event_is_preferred():
    preview = extract_preview(
        page(jsonld=MEETUP_LIKE, og={"title": "OG tytuł", "image": "/img.png"}, title="Tytuł strony"),
        "https://example.org/e/1",
    )
    assert preview.title == "Spotkanie testowe" and preview.sources["title"] == "json-ld"
    assert preview.image == "https://example.org/img.png" and preview.sources["image"] == "og"
    event = preview.event
    assert (event.start_date, event.start_time, event.end_time) == (date(2026, 12, 1), time(17, 30), time(21))
    assert (event.venue, event.street, event.postal_code, event.locality) == ("Sala testowa", "ul. Testowa 1", "80-001", "Gdańsk")
    assert (event.price_min, event.is_free) == (25, False)


def test_og_and_meta_fallback_have_no_facts():
    preview = extract_preview(page(og={"title": "Tylko OG"}, desc="Opis z meta"), "https://example.org/x")
    assert (preview.title, preview.sources["title"]) == ("Tylko OG", "og")
    assert (preview.description, preview.sources["description"]) == ("Opis z meta", "meta")
    assert preview.event is None  # bez JSON-LD nie ma daty / godziny / ceny

    bare = extract_preview(page(title="Sam tytuł"), "https://example.org/y")
    assert (bare.title, bare.sources["title"]) == ("Sam tytuł", "title")


def test_zero_price_and_midnight_are_not_facts():
    node = {"@type": "Event", "name": "X", "startDate": "2026-12-03T00:00+0100", "offers": {"price": 0}}
    event = extract_preview(page(jsonld=node), "https://example.org/z").event
    assert event.start_date == date(2026, 12, 3) and event.start_time is None
    assert event.price_min is None and event.is_free is None


def gbt_event(index: int):
    items = json.loads((FIXTURES / "gbt_events.json").read_text(encoding="utf-8"))["items"]
    return map_gbt_item(items[index])


def test_enrich_fills_only_missing_fields_for_same_event():
    event = gbt_event(3)  # Azure meetup 2.12, cena nieznana, brak adresu
    preview = extract_preview(
        page(
            jsonld={**MEETUP_LIKE["@graph"][1], "startDate": "2026-12-02T18:00:00+01:00", "image": ["https://cdn.example.org/cover.jpg"]},
        ),
        "https://example.org/m",
    )
    assert preview.image == "https://cdn.example.org/cover.jpg" and preview.sources["image"] == "json-ld"
    filled = enrich_event(event, preview)
    assert "location.address" in filled and event.location.address == "ul. Testowa 1 80-001"
    assert "image_url" in filled and str(event.image_url) == "https://cdn.example.org/cover.jpg"
    assert event.location.name == "Capgemini Polska Sp. z.o.o"  # nazwa z GBT zostaje
    assert event.price.amount_min == 25 and event.price.note == "cena ze strony wydarzenia"
    assert event.raw["enriched_from"]["source"] == "json-ld"


def test_enrich_skips_other_date_or_city():
    event = gbt_event(3)
    other_day = extract_preview(page(jsonld=MEETUP_LIKE), "https://example.org/m")  # 1.12 zamiast 2.12
    assert enrich_event(event, other_day) == [] and event.location.address is None

    gdynia = {**MEETUP_LIKE["@graph"][1], "startDate": "2026-12-02T18:00:00+01:00",
              "location": {"@type": "Place", "address": {"streetAddress": "ul. Morska 1", "addressLocality": "Gdynia"}}}
    assert enrich_event(event, extract_preview(page(jsonld=gdynia), "https://example.org/g")) == []
