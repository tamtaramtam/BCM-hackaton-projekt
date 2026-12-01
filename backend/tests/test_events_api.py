"""GET /api/events — filtry na wydarzeniach z fixture'ów (bez bazy i bez internetu).

Wydarzenia przechodzą pełną drogę: parser -> wiersz do bazy (event_to_row) -> model (row_to_event).
"""

import json
import uuid
from datetime import date, time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers.events import _repository
from app.scrapers import gak, nck
from app.scrapers.gbt import map_gbt_item
from app.scrapers.trojmiasto import extract_jsonld_events, map_trojmiasto_event, parse_listing_items
from app.services.event_repository import row_to_event
from app.services.event_store import event_to_row

FIXTURES = Path(__file__).parent / "fixtures"
TODAY = date(2026, 12, 1)


def read(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def nck_card(event_id: str) -> dict:
    return {"url": f"https://www.nck.org.pl/pl/wydarzenie/{event_id}/x", "title": None,
            "date_text": None, "end_date": None, "tags": [], "place": None}


def scraped_events():
    gak_cards = {c["url"]: c for c in gak.parse_listing(read("gak_listing_12-2026.html"), 2026, 12)}
    card = lambda part: next(c for u, c in gak_cards.items() if part in u)  # noqa: E731
    events = [
        gak.parse_detail(read("gak_detail_warsztaty_mikolajkowe.html"), card("mikolajkowe"), TODAY),  # 05.12 17:00
        gak.parse_detail(read("gak_detail_grupa_tworzymy.html"), card("tworzymy"), TODAY),  # 1/8/15.12 12:30
        nck.parse_detail(read("nck_detail_salon.html"), nck_card("7302"), TODAY),  # 20.12 11:00-12:30
        nck.parse_detail(read("nck_detail_jazz.html"), nck_card("7301"), TODAY),  # 29.12 19:00, 80-100 zł
        nck.parse_detail(read("nck_detail_festiwal.html"), nck_card("7324"), TODAY),  # 9-13.12, cena ?
    ]
    events += [map_gbt_item(i) for i in json.loads(read("gbt_events.json"))["items"]]
    listing = read("trojmiasto_listing.html")
    items = parse_listing_items(listing)
    for node in extract_jsonld_events(listing):
        imp_id = node["url"].rsplit("imp", 1)[-1].removesuffix(".html")
        events.append(map_trojmiasto_event(node, items.get(imp_id)))
    return [e for e in events if e is not None]


class FakeRepository:
    def __init__(self) -> None:
        rows = []
        for event in scraped_events():
            row = event_to_row(event, "2026-12-01T00:00:00+00:00")
            row["id"] = str(uuid.uuid4())
            rows.append(row)
        self.events = [row_to_event(r) for r in rows]

    def list_active(self):
        return self.events


@pytest.fixture
def client():
    app.dependency_overrides[_repository] = FakeRepository
    yield TestClient(app)
    app.dependency_overrides.clear()


def titles(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [e["title"] for e in response.json()["events"]]


def test_roundtrip_keeps_source_facts():
    events = {e.title: e for e in FakeRepository().events}
    salon = next(e for t, e in events.items() if t.startswith("263. Krakowski Salon"))
    assert salon.accessibility_notes.startswith("Udogodnienia: pętla indukcyjna")
    assert str(salon.start_time) == "11:00:00" and salon.price.is_free is True
    assert salon.location.address == "ul. Korzenna 33/35, 80-851 Gdańsk"


def test_single_day(client):
    found = titles(client.get("/api/events", params={"date": "2026-12-05"}))
    assert "Warsztaty mikołajkowe" in found
    assert "Ralph Kaminski | GÓRA" in found
    assert "263. Krakowski Salon Poezji w Gdańsku | „Kiedy ucho robi oko”" not in found


def test_occurrence_dates_and_multi_day(client):
    found = titles(client.get("/api/events", params={"date": "2026-12-08"}))
    assert "grupa TworzyMy | grudniowe spotkania" in found  # termin 8.12 z listy terminów
    found = titles(client.get("/api/events", params={"date": "2026-12-11"}))
    assert "Actus Humanus Nativitas 2026" in found  # festiwal 9–13.12
    assert "grupa TworzyMy | grudniowe spotkania" not in found


def test_range_has_matching_dates(client):
    data = client.get("/api/events", params={"date": "2026-12-01", "date_to": "2026-12-31"}).json()
    tworzymy = next(e for e in data["events"] if e["title"].startswith("grupa TworzyMy"))
    assert tworzymy["matching_dates"] == ["2026-12-01", "2026-12-08", "2026-12-15"]
    starts = [e["matching_dates"][0] for e in data["events"]]
    assert starts == sorted(starts)


def test_returns_all_events_by_default_and_pages_on_request(client):
    params = {"date": "2026-12-01", "date_to": "2026-12-31"}
    data = client.get("/api/events", params=params).json()
    assert data["count"] == data["total"] and data["limit"] is None
    page = client.get("/api/events", params={**params, "limit": 2, "offset": 1}).json()
    # id w FakeRepository są losowane przy każdym zapytaniu — porównujemy tytuły
    assert page["count"] == 2 and [e["title"] for e in page["events"]] == [e["title"] for e in data["events"][1:3]]


def test_ongoing_events_get_date_label(client):
    data = client.get("/api/events", params={"date": "2026-12-11"}).json()
    festival = next(e for e in data["events"] if e["title"] == "Actus Humanus Nativitas 2026")  # 9–13.12
    assert festival["ongoing"] is True and festival["next_date"] == "2026-12-11"
    assert festival["date_label"] == "trwa do 13.12.2026"
    single = client.get("/api/events", params={"date": "2026-12-05"}).json()["events"]
    warsztaty = next(e for e in single if e["title"] == "Warsztaty mikołajkowe")
    assert warsztaty["ongoing"] is False and warsztaty["date_label"] == "05.12.2026"


def test_time_window_keeps_unknown_time_unless_strict(client):
    params = {"date": "2026-12-03", "time_from": "12:00", "time_to": "16:00"}
    # PG z GBT: 3.12 bez godziny -> zostaje (brak danych), odpada przy strict
    assert any("przywództwo" in t for t in titles(client.get("/api/events", params=params)))
    assert not any("przywództwo" in t for t in titles(client.get("/api/events", params={**params, "strict": True})))


def test_time_window_overlap(client):
    morning = titles(client.get("/api/events", params={"date": "2026-12-20", "time_from": "12:00", "time_to": "14:00"}))
    assert any(t.startswith("263. Krakowski Salon") for t in morning)  # 11:00–12:30 nachodzi na okno
    evening = titles(client.get("/api/events", params={"date": "2026-12-20", "time_from": "15:00"}))
    assert not any(t.startswith("263. Krakowski Salon") for t in evening)


def test_budget_and_free(client):
    params = {"date": "2026-12-01", "date_to": "2026-12-31"}
    cheap = titles(client.get("/api/events", params={**params, "max_price": 50}))
    assert "Ralph Kaminski | GÓRA" not in cheap  # 246 zł
    assert "Actus Humanus Nativitas 2026" in cheap  # cena nieznana -> zostaje
    assert "Wojtek Mazolewski „Solo” | Pomorski Jazz" not in cheap  # od 80 zł
    free = titles(client.get("/api/events", params={**params, "free": True}))
    assert "Warsztaty mikołajkowe" in free
    assert "Actus Humanus Nativitas 2026" not in free  # nie potwierdzono, że darmowe


def test_type_audience_accessible_and_text(client):
    params = {"date": "2026-12-01", "date_to": "2026-12-31"}
    concerts = titles(client.get("/api/events", params={**params, "type": "koncert"}))
    assert concerts == [
        "Ralph Kaminski | GÓRA",  # Trójmiasto.pl, kategoria "koncerty"
        "W samo południe: Juli Deák",
        "Wojtek Mazolewski „Solo” | Pomorski Jazz",
    ]
    seniors = client.get("/api/events", params={**params, "audience": "seniorzy", "strict": True})
    assert titles(seniors) == ["grupa TworzyMy | grudniowe spotkania"]
    accessible = titles(client.get("/api/events", params={**params, "accessible": True}))
    assert accessible and all(t not in accessible for t in ["Ralph Kaminski | GÓRA"])
    assert titles(client.get("/api/events", params={**params, "q": "barańczak"})) == [
        "263. Krakowski Salon Poezji w Gdańsku | „Kiedy ucho robi oko”"
    ]


def test_city_default_and_validation(client):
    # GBT ma też wydarzenia online — domyślnie tylko Gdańsk
    data = client.get("/api/events", params={"date": "2026-12-01", "date_to": "2026-12-31"}).json()
    assert {e["location"]["city"] for e in data["events"]} == {"Gdańsk"}
    assert client.get("/api/events", params={"date": "2026-12-10", "date_to": "2026-12-01"}).status_code == 422
    assert client.get("/api/events", params={"date": "2026-12-01", "date_to": "2027-03-01"}).status_code == 422


def _cycle(**kwargs):
    from app.models.event import Event

    base = dict(
        id=str(uuid.uuid4()), title="Cykl", source_name="GAK", source_url="https://gak.gda.pl/x/",
        start_date=date(2026, 1, 28), end_date=date(2026, 12, 31),
    )
    return Event(**{**base, **kwargs})


def test_weekly_cycle_only_on_its_weekday():
    from app.models.event import OpeningHoursEntry
    from app.services.event_query import EventFilters, matches, schedule_precision

    wednesdays = _cycle(opening_hours=[OpeningHoursEntry(weekday=2, opens_at="15:30")])
    assert schedule_precision(wednesdays) == "weekly"
    week = EventFilters(date_from=date(2026, 11, 30), date_to=date(2026, 12, 6))
    assert matches(wednesdays, week) == [date(2026, 12, 2)]
    assert matches(wednesdays, EventFilters(date_from=date(2026, 12, 1), date_to=date(2026, 12, 1))) is None
    evening = EventFilters(date_from=date(2026, 12, 2), date_to=date(2026, 12, 2), time_from=time(18))
    assert matches(wednesdays, evening) is None  # 15:30 nie mieści się w oknie


def test_range_without_weekdays_is_marked_and_dropped_when_strict():
    from app.models.event import OpeningHoursEntry
    from app.services.event_query import EventFilters, matches, schedule_precision

    exhibition = _cycle(opening_hours=[OpeningHoursEntry(on_date=date(2026, 1, 28), opens_at="18:00", note="wernisaż")])
    assert schedule_precision(exhibition) == "range"
    day = dict(date_from=date(2026, 12, 1), date_to=date(2026, 12, 1))
    assert matches(exhibition, EventFilters(**day)) == [date(2026, 12, 1)]  # wernisaż nie zawęża zakresu
    assert matches(exhibition, EventFilters(**day, strict=True)) is None


def test_search_radius_excludes_distant_or_unlocated_events():
    from app.services.event_query import EventFilters, matches

    center = dict(latitude=54.35, longitude=18.65)
    nearby = _cycle(location={**center, "latitude": 54.355})
    distant = _cycle(location={**center, "latitude": 54.40})
    unlocated = _cycle()
    filters = EventFilters(
        date_from=date(2026, 12, 1),
        date_to=date(2026, 12, 1),
        latitude=center["latitude"],
        longitude=center["longitude"],
        radius_km=1,
    )

    assert matches(nearby, filters) == [date(2026, 12, 1)]
    assert matches(distant, filters) is None
    assert matches(unlocated, filters) is None


@pytest.mark.parametrize(
    "params",
    [
        {"latitude": 54.35, "longitude": 18.65},
        {"latitude": 54.35, "radius_km": 5},
        {"longitude": 18.65, "radius_km": 5},
    ],
)
def test_search_radius_requires_all_location_parameters(client, params):
    response = client.get("/api/events", params=params)

    assert response.status_code == 422
    assert "muszą być podane razem" in response.json()["detail"]


def test_local_file_repository_uses_latest_file_per_source(tmp_path):
    from app.services.event_repository import LocalFileEventRepository

    events = [e.model_dump(mode="json") for e in scraped_events() if e.source_name == "Gdańsk Bay Tech"]
    (tmp_path / "gbt_20261201_100000.json").write_text(json.dumps({"events": events[:1]}), encoding="utf-8")
    (tmp_path / "gbt_20261201_120000.json").write_text(json.dumps({"events": events}), encoding="utf-8")
    loaded = LocalFileEventRepository(tmp_path).list_active()
    assert len(loaded) == len(events)  # tylko nowszy plik
    assert loaded[0].id == LocalFileEventRepository(tmp_path).list_active()[0].id  # stabilne id


def test_no_database_configured_returns_503(monkeypatch):
    from app.services import event_repository

    def boom():
        raise RuntimeError("Brak SUPABASE_URL lub SUPABASE_ANON_KEY w backend/.env")

    monkeypatch.setattr(event_repository, "get_event_repository", boom)
    response = TestClient(app).get("/api/events")
    assert response.status_code == 503 and "SUPABASE" in response.json()["detail"]
