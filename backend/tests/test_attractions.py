"""Miejsca stałe z OpenStreetMap: godziny otwarcia, mapowanie tagów, API i planer (offline)."""

from datetime import date, time

import pytest
from fastapi.testclient import TestClient

from app.attractions import store
from app.attractions.build import build, normalize_url
from app.attractions.opening_hours import hours_on, is_parseable
from app.main import app
from app.services.planner import PlanRequest, plan_day
from app.services.weather import parse_weatherapi

WED, SAT, XMAS_EVE = date(2026, 12, 2), date(2026, 12, 5), date(2026, 12, 24)


def t(h: int, m: int = 0) -> time:
    return time(h, m)


# --- opening_hours ------------------------------------------------------------


@pytest.mark.parametrize("raw, day, expected", [
    ("Mo-Fr 10:00-18:00; Sa 10:00-14:00; Su off", SAT, [(t(10), t(14))]),
    ("Mo-Fr 10:00-18:00; Sa 10:00-14:00; Su off", date(2026, 12, 6), []),
    ("Tu-Su 10:00-17:00", date(2026, 11, 30), []),  # poniedziałek nieobjęty = zamknięte
    ("Mo-Fr 11:00-19:00; We 09:00-15:00; Sa, Su, PH off", WED, [(t(9), t(15))]),  # późniejsza reguła wygrywa
    ("Mo-Tu, Th-Fr 09:00-19:00; We, Sa 09:00-15:00", XMAS_EVE, [(t(9), t(19))]),
    ("Mo-Fr 10:00-13:00,14:00-18:00", WED, [(t(10), t(13)), (t(14), t(18))]),
    ("Mo-Fr 10:00-21:00, Sa 10:00-15:00", SAT, [(t(10), t(15))]),
    ("May-Sep Mo-Su 10:00-20:00; Oct-Apr Mo-Su 10:00-18:00", WED, [(t(10), t(18))]),
    ("Mo-Su 10:00-21:00; Jan 01,Dec 23-26, Dec 31 off", XMAS_EVE, []),
    ("24/7", WED, [(t(0), t(23, 59))]),
    ("Fr 20:00-02:00", date(2026, 12, 4), [(t(20), t(23, 59))]),
])
def test_opening_hours(raw, day, expected):
    assert hours_on(raw, day) == expected


def test_unknown_syntax_is_not_guessed():
    assert not is_parseable('Nov-Feb "Track open depending on weather conditions"')
    assert not is_parseable("sunrise-sunset")
    assert not is_parseable(None)
    assert hours_on("week 1-53 Mo 10:00-12:00", WED) is None


# --- mapowanie OSM ------------------------------------------------------------

OVERPASS = {"elements": [
    {"type": "node", "id": 1, "lat": 54.35, "lon": 18.65, "tags": {
        "tourism": "museum", "name": "Muzeum Testowe", "opening_hours": "Tu-Su 10:00-18:00",
        "wheelchair": "yes", "fee": "yes", "website": "muzeum.example.org",
        "addr:street": "Długa", "addr:housenumber": "1", "addr:postcode": "80-001", "addr:city": "Gdańsk"}},
    {"type": "way", "id": 2, "center": {"lat": 54.355, "lon": 18.655}, "tags": {
        "leisure": "park", "name": "Park Testowy", "opening_hours": "24/7", "fee": "no"}},
    {"type": "node", "id": 3, "lat": 54.36, "lon": 18.64, "tags": {"tourism": "attraction", "name": "Pomnik bez strony"}},
    {"type": "node", "id": 4, "lat": 54.36, "lon": 18.64, "tags": {"tourism": "museum"}},  # bez nazwy
    {"type": "node", "id": 5, "lat": 54.37, "lon": 18.62, "tags": {
        "leisure": "swimming_pool", "name": "Basen hotelowy", "access": "customers"}},
    {"type": "node", "id": 6, "lat": 54.37, "lon": 18.62, "tags": {
        "amenity": "library", "name": "Biblioteka Testowa", "opening_hours": "Mo-Fr 12:00-19:00"}},
]}


def attractions():
    return build(OVERPASS)


def test_osm_mapping_only_facts_from_tags():
    by_name = {a.name: a for a in attractions()}
    assert set(by_name) == {"Muzeum Testowe", "Park Testowy", "Biblioteka Testowa"}
    museum = by_name["Muzeum Testowe"]
    assert museum.source_url == "https://www.openstreetmap.org/node/1"
    assert museum.website == "https://muzeum.example.org"
    assert museum.address == "Długa 1, 80-001, Gdańsk"
    assert (museum.is_free, museum.indoor, museum.hours_known) == (False, True, True)
    assert "wózku" in museum.accessibility_notes
    park = by_name["Park Testowy"]
    assert (park.is_free, park.indoor, park.indoor_basis) == (True, False, "kategoria: park")
    assert by_name["Biblioteka Testowa"].is_free is None  # brak tagu fee = brak danych


def test_normalize_url():
    assert normalize_url("hedoniasquash.pl") == "https://hedoniasquash.pl"
    assert normalize_url("http://a.pl/x") == "http://a.pl/x"
    assert normalize_url("brak strony") is None


# --- API ----------------------------------------------------------------------


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(store, "_cache", attractions())
    yield TestClient(app)


def test_attractions_endpoint_open_and_unknown(client):
    data = client.get("/api/attractions", params={"date": "2026-12-05", "time_from": "11:00", "time_to": "13:00"}).json()
    by_name = {a["name"]: a for a in data["attractions"]}
    assert by_name["Muzeum Testowe"]["open_status"] == "open"
    assert by_name["Muzeum Testowe"]["date_label"] == "otwarte 10:00–18:00"
    assert "Biblioteka Testowa" not in by_name  # sobota — zamknięte
    assert data["attribution"].startswith("©")
    indoor = client.get("/api/attractions", params={"date": "2026-12-05", "indoor": "true"}).json()
    assert [a["name"] for a in indoor["attractions"]] == ["Muzeum Testowe"]
    free = client.get("/api/attractions", params={"free": "true"}).json()
    assert [a["name"] for a in free["attractions"]] == ["Park Testowy"]
    assert any(k["id"] == "muzeum" for k in client.get("/api/attractions/kinds").json()["kinds"])


# --- planer -------------------------------------------------------------------


def request(**kwargs) -> PlanRequest:
    base = dict(start=(54.351, 18.651), start_name="Start", day=SAT, time_from=t(10), time_to=t(18), max_items=3)
    return PlanRequest(**{**base, **kwargs})


def test_plan_fills_day_with_attractions_and_flags_estimates():
    plan = plan_day([], request(), None, None, attractions())
    places = [i for i in plan["items"] if i["kind"] == "attraction"]
    assert places and all(i["end_time_estimated"] for i in places)
    museum = next(i for i in places if i["attraction"]["name"] == "Muzeum Testowe")
    assert museum["attraction"]["open_today"] == ["10:00–18:00"]
    assert any("czas wizyty szacowany" in w for w in plan["warnings"])


def test_plan_rain_and_zero_budget_with_attractions():
    rain = parse_weatherapi({"forecast": {"forecastday": [{"date": SAT.isoformat(), "hour": [
        {"time": f"{SAT} {h:02d}:00", "chance_of_rain": 90, "will_it_rain": 1, "precip_mm": 2.0,
         "condition": {"text": "Deszcz"}} for h in range(24)]}]}}, SAT)
    wet = plan_day([], request(), None, rain, attractions())
    assert {i["attraction"]["name"] for i in wet["items"] if i["kind"] == "attraction"} == {"Muzeum Testowe"}
    free = plan_day([], request(budget=0), None, None, attractions())
    assert {i["attraction"]["name"] for i in free["items"] if i["kind"] == "attraction"} == {"Park Testowy"}


def test_gastro_and_culture_venues_mapping_and_planner_cap():
    payload = {
        "elements": [
            {"type": "node", "id": 101, "lat": 54.3511, "lon": 18.6511, "tags": {
                "amenity": "cafe", "name": "Kawiarnia z godzinami", "opening_hours": "Mo-Su 09:00-20:00",
                "wheelchair": "yes"}},
            {"type": "node", "id": 102, "lat": 54.3512, "lon": 18.6512, "tags": {
                "amenity": "cafe", "name": "Kawiarnia bez godzin"}},
            {"type": "node", "id": 103, "lat": 54.3513, "lon": 18.6513, "tags": {
                "amenity": "restaurant", "name": "Restauracja pełna", "opening_hours": "Mo-Su 11:00-22:00",
                "website": "https://restauracja.example.org"}},
            {"type": "node", "id": 104, "lat": 54.3514, "lon": 18.6514, "tags": {
                "amenity": "restaurant", "name": "Restauracja bez strony", "opening_hours": "Mo-Su 11:00-22:00"}},
            {"type": "node", "id": 105, "lat": 54.3515, "lon": 18.6515, "tags": {
                "amenity": "cinema", "name": "Kino Kameralne", "opening_hours": "Mo-Su 10:00-22:00"}},
            {"type": "node", "id": 106, "lat": 54.3516, "lon": 18.6516, "tags": {
                "amenity": "community_centre", "name": "Dom Sąsiedzki Test"}},
        ]
    }
    built = build(payload)
    by_name = {a.name: a for a in built}
    assert set(by_name) == {"Kawiarnia z godzinami", "Restauracja pełna", "Kino Kameralne", "Dom Sąsiedzki Test"}
    assert by_name["Kawiarnia z godzinami"].kind == "kawiarnia"
    assert by_name["Kawiarnia z godzinami"].indoor is True
    assert by_name["Kawiarnia z godzinami"].is_free is None  # brak ceny w OSM -> brak danych
    assert by_name["Restauracja pełna"].kind == "restauracja"
    assert by_name["Kino Kameralne"].kind == "kino"
    assert by_name["Dom Sąsiedzki Test"].kind == "klub_sasiedzki"

    # Planer: najwyżej jeden lokal gastronomiczny (kawiarnia / restauracja) w automatycznym planie
    plan = plan_day([], request(max_items=3), None, None, built)
    placed_kinds = [i["attraction"]["kind"] for i in plan["items"] if i["kind"] == "attraction"]
    assert "kino" in placed_kinds
    assert sum(1 for k in placed_kinds if k in {"kawiarnia", "restauracja"}) <= 1

