"""Testy parserów na zapisanych fragmentach prawdziwych stron (bez sieci).

    cd backend
    python -m pytest
"""

import json
from datetime import date, time
from pathlib import Path

from app.models.event import AudienceTag, EventGenre, EventType
from app.scrapers.common import (
    infer_years,
    parse_price_text,
    parse_short_date,
    parse_times,
    recurring_weekdays,
    split_iso_datetime,
    time_after_godz,
    times_after_godz,
)
from app.scrapers.gak import parse_detail, parse_listing
from app.scrapers.gbt import map_gbt_item
from app.scrapers import nck
from app.scrapers.trojmiasto import extract_jsonld_events, map_trojmiasto_event, parse_listing_items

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


def test_past_events_are_dropped():
    from app.models.event import OpeningHoursEntry
    from app.scrapers.event_scraper import ScrapedEvent, is_past

    today = date(2026, 12, 1)
    base = dict(title="x", source_name="s", source_url="https://example.org/x")
    assert is_past(ScrapedEvent(**base, start_date=date(2026, 11, 30)), today)
    assert is_past(ScrapedEvent(**base, start_date=date(2025, 1, 9)), today)  # stara impreza bez końca
    assert not is_past(ScrapedEvent(**base, start_date=date(2026, 11, 19), end_date=date(2027, 1, 24)), today)
    assert not is_past(ScrapedEvent(**base, start_date=date(2026, 12, 1)), today)
    with_future_date = ScrapedEvent(**base, start_date=date(2026, 11, 3),
                                    opening_hours=[OpeningHoursEntry(on_date=date(2026, 12, 8))])
    assert not is_past(with_future_date, today)
    assert not is_past(ScrapedEvent(**base), today)  # brak daty -> nie wiemy, zostaje


def test_geocode_queries_skips_single_word_name_and_never_emits_none():
    from app.models.event import EventLocation
    from app.scrapers.event_scraper import ScrapedEvent, geocode_queries

    base = dict(title="x", source_name="s", source_url="https://example.org/x")
    single = ScrapedEvent(**base, location=EventLocation(name="GAK. Plama", city="Gdańsk"))
    assert geocode_queries(single) == []
    multi = ScrapedEvent(**base, location=EventLocation(name="GAK. Scena Muzyczna", city="Gdańsk"))
    assert geocode_queries(multi) == ["Scena Muzyczna, Gdańsk"]


def test_recurring_weekdays_only_explicit():
    assert recurring_weekdays("środy 15:30") == [2]
    assert recurring_weekdays("wtorki i czwartki 17:00") == [1, 3]
    assert recurring_weekdays(None, "każdy poniedziałek od 28 września 2026, godz. 17:00") == [0]
    assert recurring_weekdays("18:00-20:00", "Treningi w każdą środę do 16 grudnia") == [2]
    assert recurring_weekdays("18:00", "od 4 września do 4 grudnia 2026, wybrane piątki") == []
    assert recurring_weekdays("17:00", "w każdy pierwszy wtorek miesiąca") == []
    assert recurring_weekdays("wernisaż 18:00") == []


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
    assert single["image_url"] == "https://gak.gda.pl/wp-content/uploads/2026/11/www-3-768x448.png"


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
    assert str(event.image_url) == "https://gak.gda.pl/wp-content/uploads/2026/11/www-3.png"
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


def test_trojmiasto_listing_category_genre_and_price():
    html = read("trojmiasto_listing.html")
    items = parse_listing_items(html)
    nodes = {n["url"]: n for n in extract_jsonld_events(html)}

    ralph = map_trojmiasto_event(nodes["https://www.trojmiasto.pl/imprezy/Ralph-Kaminski-GORA-imp604513.html"], items["604513"])
    assert ralph.specification.event_type == EventType.KONCERT
    assert ralph.specification.genres == [EventGenre.POP]
    # cena z karty ("bilety 240 zł ulgowy 230 zł") zamiast jednej kwoty z JSON-LD
    assert (ralph.price.amount_min, ralph.price.amount_max) == (230, 240)
    assert ralph.price.note == "bilety 240 zł ulgowy 230 zł"
    assert ralph.category == "koncerty"

    deak = map_trojmiasto_event(nodes["https://www.trojmiasto.pl/imprezy/W-samo-poludnie-Juli-Deak-imp603144.html"], items["603144"])
    assert deak.price.amount_min == 50  # JSON-LD nie miał ceny, karta ma
    assert deak.specification.genres == [EventGenre.JAZZ]


def test_trojmiasto_imp_id_formats():
    from app.scrapers.trojmiasto import imp_id

    assert imp_id("https://www.trojmiasto.pl/imprezy/Ralph-Kaminski-GORA-imp604513.html") == "604513"
    assert imp_id("https://www.trojmiasto.pl/kultura/Szalone-Nozyczki-s4122.html?imp=601805") == "601805"
    assert imp_id("https://www.trojmiasto.pl/euroshorts/") is None


def test_trojmiasto_listing_description_is_marked_as_cut():
    events = [map_trojmiasto_event(n) for n in extract_jsonld_events(read("trojmiasto_listing.html"))]
    ralph = events[0]
    assert ralph.description and ralph.description.startswith("Mniej fajerwerków")
    # skrót z listingu (150 znaków) jest ucięty w pół słowa — oznaczamy go wielokropkiem
    assert any(e.description and e.description.endswith("…") for e in events[1:])


def test_trojmiasto_full_description_from_event_page():
    from app.scrapers.trojmiasto import parse_event_description

    text = parse_event_description(read("trojmiasto_event.html"))
    assert text.startswith("Zapraszamy na pokaz powarsztatowy")
    assert "Bilety 10PLN" in text
    assert "\n\n" in text  # akapity zachowane
    assert "materiałów prasowych" not in text  # dopisek portalu pominięty


def test_trojmiasto_raw_without_description_duplicate():
    event = map_trojmiasto_event(extract_jsonld_events(read("trojmiasto_listing.html"))[0])
    assert str(event.image_url) == "https://s-trojmiasto.pl/zdj/c/n/3/4453/600x0/4453706__kr.webp"
    assert not {"description", "performer"} & set(event.raw)
    assert event.raw["url"] == str(event.source_url)


# --- NCK --------------------------------------------------------------------


def test_nck_card_end_dates():
    assert nck.card_end_date("29/12/2026") == date(2026, 12, 29)
    assert nck.card_end_date("09-13/12/2026") == date(2026, 12, 13)
    assert nck.card_end_date("04.12-24.01/2026") == date(2027, 1, 24)  # przez nowy rok
    assert nck.card_end_date("coś innego") is None


def test_nck_listing():
    cards = nck.parse_listing(read("nck_listing.html"))
    assert len(cards) == 4
    assert all(c["url"].startswith("https://www.nck.org.pl/pl/wydarzenie/") for c in cards)
    upcoming = [c for c in cards if c["end_date"] is None or c["end_date"] >= date(2026, 12, 1)]
    assert len(upcoming) == 3  # 24/11/2026 to archiwum


def _nck_card(event_id: str) -> dict:
    """Minimalna karta z listingu — szczegóły i tak biorą dane ze strony wydarzenia."""
    return {
        "url": f"https://www.nck.org.pl/pl/wydarzenie/{event_id}/x",
        "title": None,
        "date_text": None,
        "end_date": None,
        "tags": [],
        "place": None,
    }


def test_nck_detail_with_accessibility_and_time_range():
    event = nck.parse_detail(read("nck_detail_salon.html"), _nck_card("7302"), today=date(2026, 12, 1))
    assert event.start_date == date(2026, 12, 20) and event.end_date is None
    assert (event.start_time, event.end_time) == (time(11), time(12, 30))
    assert event.price.is_free is True and event.price.note == "wolny"
    assert event.accessibility_notes.startswith("Udogodnienia: pętla indukcyjna")
    assert "szczególnymi potrzebami" in event.accessibility_notes
    assert event.location.name.startswith("NCK – Ratusz Staromiejski")
    assert event.location.address == "ul. Korzenna 33/35, 80-851 Gdańsk"  # ze strony kontaktowej NCK
    assert event.specification.event_type == EventType.SPOTKANIE
    assert event.external_id == "7302"
    assert "Termin:" not in event.description


def test_nck_detail_price_from_text():
    event = nck.parse_detail(read("nck_detail_jazz.html"), _nck_card("7301"), today=date(2026, 12, 1))
    assert (event.price.amount_min, event.price.amount_max, event.price.is_free) == (80, 100, False)
    assert event.start_time == time(19) and event.end_time is None
    assert event.specification.event_type == EventType.KONCERT
    assert "Pomorski Jazz" in event.specification.tags


def test_nck_and_event_store_image_url_roundtrip():
    from app.services.event_repository import row_to_event
    from app.services.event_store import event_to_row

    html = (
        '<html><head><meta property="og:image" content="/sites/default/files/media/concert.png"></head>'
        + read("nck_detail_jazz.html").replace("<html><body>", "<body>")
    )
    event = nck.parse_detail(html, _nck_card("7301"), today=date(2026, 12, 1))
    assert str(event.image_url) == "https://www.nck.org.pl/sites/default/files/media/concert.png"

    row = event_to_row(event, seen_at="2026-12-01T00:00:00Z")
    row["id"] = "00000000-0000-0000-0000-000000000001"
    assert row["image_url"] == "https://www.nck.org.pl/sites/default/files/media/concert.png"
    assert row["raw"]["image_url"] == "https://www.nck.org.pl/sites/default/files/media/concert.png"

    # Działa zarówno z kolumną image_url, jak i z fallbackiem z raw (przed migracją 009).
    assert str(row_to_event(row).image_url) == "https://www.nck.org.pl/sites/default/files/media/concert.png"
    without_col = {k: v for k, v in row.items() if k != "image_url"}
    assert str(row_to_event(without_col).image_url) == "https://www.nck.org.pl/sites/default/files/media/concert.png"


def test_nck_multi_day_festival_has_no_invented_schedule():
    event = nck.parse_detail(read("nck_detail_festiwal.html"), _nck_card("7324"), today=date(2026, 12, 1))
    assert (event.start_date, event.end_date) == (date(2026, 12, 9), date(2026, 12, 13))
    assert event.start_time == time(18) and event.opening_hours == []
    assert event.price.missing is True  # "bilety www.actushumanus.com" — bez kwoty
    assert event.specification.tags.count("Wydarzenie zewnętrzne") == 1


def test_nck_skips_events_outside_gdansk_and_past():
    card = _nck_card("7325")
    assert nck.parse_detail(read("nck_detail_wystawa_ustka.html"), card, today=date(2026, 12, 1)) is None
    assert nck.parse_detail(read("nck_detail_jazz.html"), _nck_card("7301"), today=date(2027, 1, 5)) is None
