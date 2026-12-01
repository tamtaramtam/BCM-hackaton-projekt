"""Testy parserów na zapisanych fragmentach prawdziwych stron (bez sieci).

    cd backend
    python -m pytest
"""

import json
from datetime import date, time
from pathlib import Path

from app.models.event import AudienceTag, EventType
from app.scrapers.common import (
    infer_years,
    parse_price_text,
    parse_short_date,
    parse_times,
    split_iso_datetime,
    time_after_godz,
    times_after_godz,
)
from app.scrapers.gak import parse_detail, parse_listing
from app.scrapers.gbt import map_gbt_item
from app.scrapers.trojmiasto import extract_jsonld_events, map_trojmiasto_event

FIXTURES = Path(__file__).parent / "fixtures"


def read(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


# --- common -----------------------------------------------------------------


def test_split_iso_midnight_means_unknown_time():
    assert split_iso_datetime("2026-09-24T00:00:00+00:00") == (date(2026, 9, 24), None)
    # 23:00 UTC = północ w Warszawie -> sam dzień
    assert split_iso_datetime("2026-12-02T23:00:00+00:00") == (date(2026, 12, 3), None)
    assert split_iso_datetime("2026-12-01T16:30:00+00:00") == (date(2026, 12, 1), time(17, 30))
    assert split_iso_datetime(None) == (None, None)
    assert split_iso_datetime("nie-data") == (None, None)


def test_parse_times_and_dates():
    assert parse_times("18:00-20:00") == (time(18), time(20))
    assert parse_times("17:00") == (time(17), None)
    assert parse_times("brak") == (None, None)
    assert time_after_godz("Koncert 5 grudnia 2026 (sobota), godz. 20:00") == time(20)
    assert time_after_godz("Koncert 5 grudnia 2026") is None
    assert times_after_godz("Stand-up 3 grudnia 2026 (czwartek), godz. 17:00, 20:00") == [time(17), time(20)]
    assert parse_short_date("05.12.26 sobota") == date(2026, 12, 5)
    assert parse_short_date("5 grudnia") is None


def test_parse_price_never_invents():
    assert parse_price_text("bezpłatny, zapisy") == {"note": "bezpłatny, zapisy", "is_free": True}
    assert parse_price_text("bilety 10 zł")["amount_min"] == 10
    both = parse_price_text("bilety 80/100 zł")
    assert (both["amount_min"], both["amount_max"], both["is_free"]) == (80, 100, False)
    partly_free = parse_price_text("0–15 zł")
    assert (partly_free["amount_min"], partly_free["amount_max"], partly_free["is_free"]) == (0, 15, None)
    assert parse_price_text("zapisy przez formularz") == {"note": "zapisy przez formularz"}
    assert parse_price_text(None) == {"note": None}


def test_infer_years_from_listing_month():
    # zakres przechodzący przez nowy rok, pokazany w grudniu
    assert infer_years([(5, 11), (3, 1)], 2026, 12) == [date(2026, 11, 5), date(2027, 1, 3)]
    # ta sama karta pokazana w styczniu
    assert infer_years([(5, 11), (3, 1)], 2027, 1) == [date(2026, 11, 5), date(2027, 1, 3)]
    # lista terminów
    assert infer_years([(1, 12), (8, 12)], 2026, 12) == [date(2026, 12, 1), date(2026, 12, 8)]
    # nie obejmuje miesiąca listingu -> brak danych zamiast zgadywania
    assert infer_years([(5, 3)], 2026, 12) is None


# --- GBT --------------------------------------------------------------------


def test_gbt_mapping():
    items = json.loads(read("gbt_events.json"))["items"]
    events = [map_gbt_item(item) for item in items]

    assert events[0] is None  # nabór grantowy pominięty

    salon = events[1]
    assert salon.start_date == date(2026, 12, 1) and salon.start_time == time(17, 30)
    assert salon.price.is_free is True
    assert salon.specification.event_type == EventType.SPOTKANIE
    assert salon.raw["ai_processed"] is True

    pg = events[2]
    assert pg.start_date == date(2026, 12, 3) and pg.start_time is None  # godzina nieznana
    assert pg.end_time == time(20)

    unknown_cost = events[3]
    assert unknown_cost.price.missing is True and unknown_cost.price.amount_min is None


# --- GAK --------------------------------------------------------------------


def test_gak_listing_range_list_single():
    cards = {c["url"].rstrip("/").rsplit("/", 1)[-1]: c for c in parse_listing(read("gak_listing_12-2026.html"), 2026, 12)}

    cyrk = cards["otwarte-spotkania-cyrkowe-2026"]
    assert cyrk["is_range"] and cyrk["dates"] == [date(2026, 3, 4), date(2026, 12, 16)]

    lista = cards["grupa-tworzymy-grudniowe-spotkania"]
    assert not lista["is_range"]
    assert lista["dates"] == [date(2026, 12, 1), date(2026, 12, 8), date(2026, 12, 15)]

    single = cards["warsztaty-mikolajkowe"]
    assert single["dates"] == [date(2026, 12, 5)] and single["category"] == "warsztat"


def test_gak_detail_single_event():
    card = next(c for c in parse_listing(read("gak_listing_12-2026.html"), 2026, 12) if "mikolajkowe" in c["url"])
    event = parse_detail(read("gak_detail_warsztaty_mikolajkowe.html"), card, today=date(2026, 12, 1))

    assert event.title == "Warsztaty mikołajkowe"
    assert event.start_date == date(2026, 12, 5) and event.start_time == time(17)
    assert event.end_time is None
    assert event.price.is_free is True and event.price.note == "bezpłatny, zapisy"
    assert event.location.name == "GAK. Gama"
    assert event.audience == [AudienceTag.RODZINY]
    assert event.specification.event_type == EventType.WARSZTAT
    assert event.accessibility_notes and "Podjazd" in event.accessibility_notes
    assert "Kiedy:" not in (event.description or "")


def test_gak_detail_list_of_dates_becomes_occurrences():
    card = next(c for c in parse_listing(read("gak_listing_12-2026.html"), 2026, 12) if "tworzymy" in c["url"])
    event = parse_detail(read("gak_detail_grupa_tworzymy.html"), card, today=date(2026, 12, 2))

    assert event.end_date is None  # to nie jest ciągły zakres
    assert [o.on_date for o in event.opening_hours] == [date(2026, 12, 8), date(2026, 12, 15)]
    assert all(o.opens_at == time(12, 30) for o in event.opening_hours)
    assert event.start_date == date(2026, 12, 8)
    assert event.audience == [AudienceTag.SENIORZY]


# --- Trójmiasto -------------------------------------------------------------


def test_trojmiasto_jsonld():
    nodes = extract_jsonld_events(read("trojmiasto_listing.html"))
    assert len(nodes) == 3
    events = [map_trojmiasto_event(node) for node in nodes]

    concert = events[0]
    assert concert.title == "Ralph Kaminski | GÓRA"
    assert concert.start_date == date(2026, 12, 5) and concert.start_time == time(20)
    assert concert.price.amount_min == 246
    assert concert.location.name == "Gdański Teatr Szekspirowski"
    assert concert.external_id == "imp604513"

    no_offer = events[1]
    assert no_offer.price.missing is True

    assert events[2] is None  # miejsce "Trójmiasto" — nie wiemy, czy Gdańsk
