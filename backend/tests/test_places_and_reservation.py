"""Testy katalogu ważnych punktów/dzielnic Gdańska oraz analizy rezerwacji (offline)."""

from __future__ import annotations

import uuid
from datetime import date, time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.attractions import store as attractions_store
from app.attractions.build import build as build_attractions
from app.main import app
from app.models.event import Event, EventType
from app.routers import plan as plan_router
from app.routers import transit as transit_router
from app.routers.events import _repository
from app.scrapers import gak, nck
from app.services.geocoding import in_gdansk
from app.services.planner import PlanRequest, plan_day
from app.services.reservation import analyze_attraction_reservation, analyze_event_reservation
from app.transit.places import list_gdansk_places, search_gdansk_places
from app.transit.store import TransitDataMissing

FIXTURES = Path(__file__).parent / "fixtures"
TODAY = date(2026, 12, 1)
SAT = date(2026, 12, 5)


def read_fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _make_event(
    title: str,
    *,
    note: str | None = None,
    is_free: bool | None = None,
    amount_min: float | None = None,
    description: str | None = None,
    registration_url: str | None = None,
    ticket_url: str | None = None,
    email: str | None = None,
    phone: str | None = None,
    start_time: time = time(12, 0),
    end_time: time | None = time(13, 30),
) -> Event:
    return Event(
        id=str(uuid.uuid5(uuid.NAMESPACE_URL, title)),
        title=title,
        description=description,
        start_date=SAT,
        start_time=start_time,
        end_time=end_time,
        location={"name": "GAK Test", "city": "Gdańsk", "latitude": 54.351, "longitude": 18.651},
        price={"note": note, "is_free": is_free, "amount_min": amount_min, "amount_max": amount_min},
        specification={"event_type": EventType.WARSZTAT},
        contact={"email": email, "phone": phone},
        registration_url=registration_url,
        ticket_url=ticket_url,
        source_name="GAK",
        source_url=f"https://example.org/{uuid.uuid5(uuid.NAMESPACE_URL, title)}",
    )


# --- 1. Katalog ważnych punktów i dzielnic Gdańska ----------------------------


def test_gdansk_places_catalog_integrity():
    places = list_gdansk_places()
    assert len(places) >= 65
    ids = [p["id"] for p in places]
    assert len(ids) == len(set(ids)), "ID miejsc muszą być unikalne"
    for p in places:
        assert p["kind"] in {"district", "landmark"}
        assert p["name"] and p["category"]
        assert in_gdansk(p["lat"], p["lon"]), f"{p['name']} poza granicami Gdańska"


@pytest.mark.parametrize(
    "query, expected_id",
    [
        ("lotnisko", "port-lotniczy"),
        ("GDN", "port-lotniczy"),
        ("Rębiechowo", "port-lotniczy"),
        ("stare miasto", "stare-miasto"),
        ("Morena", "piecki-migowo"),
        ("dworzec główny", "dworzec-glowny"),
        ("dworzec wrzeszcz", "dworzec-wrzeszcz"),
        ("pg", "politechnika-gdanska"),
        ("Politechnika Gdańska", "politechnika-gdanska"),
        ("ug", "uniwersytet-gdanski"),
        ("westerplatte", "westerplatte"),
    ],
)
def test_search_gdansk_places_matches_aliases_and_tokens(query: str, expected_id: str):
    hits = search_gdansk_places(query, limit=3)
    assert hits, f"Brak wyników dla zapytania: {query}"
    assert hits[0]["id"] == expected_id


def test_places_landmarks_and_search_api_offline(monkeypatch):
    client = TestClient(app)

    all_resp = client.get("/api/places/landmarks")
    assert all_resp.status_code == 200
    all_data = all_resp.json()
    assert all_data["total"] == len(all_data["places"]) >= 65
    assert "dzielnica" in all_data["categories"] and "transport" in all_data["categories"]

    districts = client.get("/api/places/landmarks", params={"kind": "district"}).json()
    assert districts["total"] >= 30
    assert all(p["kind"] == "district" for p in districts["places"])

    transport = client.get("/api/places/landmarks", params={"kind": "landmark", "category": "transport"}).json()
    assert any(p["id"] == "port-lotniczy" for p in transport["places"])

    # Wyszukiwanie dokładnego punktu z katalogu nie powinno wołać zewnętrznego Nominatim
    def fail_nominatim(*args, **kwargs):
        raise AssertionError("Nominatim nie powinien być wywołany dla dokładnego trafienia z katalogu")

    monkeypatch.setattr(transit_router.Geocoder, "search", fail_nominatim)
    monkeypatch.setattr(transit_router, "get_day", lambda day: (_ for _ in ()).throw(TransitDataMissing("offline")))

    search_resp = client.get("/api/places", params={"q": "lotnisko"})
    assert search_resp.status_code == 200
    results = search_resp.json()["results"]
    assert results[0]["id"] == "port-lotniczy"
    assert results[0]["kind"] == "landmark"
    assert results[0]["lat"] == pytest.approx(54.382632, abs=1e-4)
    assert results[0]["lon"] == pytest.approx(18.467623, abs=1e-4)


def test_plan_api_resolves_airport_from_catalog(monkeypatch):
    class EmptyRepo:
        def list_active(self):
            return []

    def fail_nominatim(*args, **kwargs):
        raise AssertionError("Nominatim nie powinien być wywołany dla 'Lotnisko'")

    monkeypatch.setattr(plan_router.Geocoder, "search", fail_nominatim)
    monkeypatch.setattr(plan_router, "get_day", lambda day: (_ for _ in ()).throw(TransitDataMissing("offline")))
    monkeypatch.setattr(plan_router, "get_forecast", lambda day: None)
    monkeypatch.setattr(attractions_store, "_cache", [])
    app.dependency_overrides[_repository] = EmptyRepo
    try:
        resp = TestClient(app).post(
            "/api/plan",
            json={
                "start": {"query": "Lotnisko"},
                "date": SAT.isoformat(),
                "time_from": "10:00",
                "time_to": "18:00",
                "weather_aware": False,
                "include_attractions": False,
            },
        )
    finally:
        app.dependency_overrides.clear()

    assert resp.status_code == 200, resp.text
    start = resp.json()["start"]
    assert start["name"] == "Port Lotniczy Gdańsk im. Lecha Wałęsy"
    assert start["lat"] == pytest.approx(54.382632, abs=1e-4)
    assert start["lon"] == pytest.approx(18.467623, abs=1e-4)


# --- 2. Analiza rezerwacji, scrapery i OSM ------------------------------------


def test_analyze_event_reservation_statuses_honest():
    no_reg = analyze_event_reservation(_make_event("Bez zapisów", note="bezpłatny, bez zapisów", is_free=True))
    assert no_reg["status"] == "not_required"
    assert no_reg["label"] == "Bez zapisów"

    req_note = analyze_event_reservation(_make_event("Zapisy GAK", note="bezpłatny, zapisy", is_free=True))
    assert req_note["status"] == "required"
    assert "Złóż rezerwację wcześniej" in req_note["message"]

    req_3m = analyze_event_reservation(_make_event("Zapisy 3M", note="Wstęp wolny wymagana rezerwacja", is_free=True))
    assert req_3m["status"] == "required"

    req_email = analyze_event_reservation(
        _make_event("Zapisy mail", note="wolny, obowiązują zapisy na adres: wiktoria.maniecka@nck.org.pl", is_free=True)
    )
    assert req_email["status"] == "required"
    assert req_email["contact_email"] == "wiktoria.maniecka@nck.org.pl"
    assert "wiktoria.maniecka@nck.org.pl" in req_email["message"]

    req_url = analyze_event_reservation(
        _make_event("Formularz", is_free=True, registration_url="https://forms.example.org/zapisy")
    )
    assert req_url["status"] == "required"
    assert req_url["action_url"] == "https://forms.example.org/zapisy"

    tickets = analyze_event_reservation(_make_event("Koncert płatny", note="bilety 80/100 zł", is_free=False, amount_min=80))
    assert tickets["status"] == "tickets"
    assert tickets["label"] == "Wymagany bilet"

    rec = analyze_event_reservation(
        _make_event("Kawiarnia spotkań", note="wolny", is_free=True, description="Rezerwacja mile widziana ze względu na liczbę miejsc.")
    )
    assert rec["status"] == "recommended"

    # Gdy źródło nie mówi nic o zapisach -> uczciwe 'unknown' („brak danych”)
    unknown = analyze_event_reservation(_make_event("Wstęp wolny bez info", note="wolny", is_free=True))
    assert unknown["status"] == "unknown"
    assert "brak danych" in unknown["label"].lower()


def test_gak_and_nck_fixtures_extract_real_booking_links():
    gak_cards = gak.parse_listing(read_fixture("gak_listing_12-2026.html"), 2026, 12)
    card = next(c for c in gak_cards if "mikolajkowe" in c["url"])
    warsztaty = gak.parse_detail(read_fixture("gak_detail_warsztaty_mikolajkowe.html"), card, today=TODAY)
    assert warsztaty.registration_url is not None
    assert "forms.cloud.microsoft" in str(warsztaty.registration_url)
    res_gak = analyze_event_reservation(warsztaty)
    assert res_gak["status"] == "required"
    assert res_gak["action_url"] == str(warsztaty.registration_url)

    nck_card = {
        "url": "https://www.nck.org.pl/pl/wydarzenie/7324/x",
        "title": None,
        "date_text": None,
        "end_date": None,
        "tags": [],
        "place": None,
    }
    festiwal = nck.parse_detail(read_fixture("nck_detail_festiwal.html"), nck_card, today=TODAY)
    assert festiwal.ticket_url is not None
    assert "actushumanus.com" in str(festiwal.ticket_url)
    res_festiwal = analyze_event_reservation(festiwal)
    assert res_festiwal["status"] == "tickets"
    assert "actushumanus.com" in res_festiwal["action_url"]

    salon = nck.parse_detail(read_fixture("nck_detail_salon.html"), {**nck_card, "url": "https://www.nck.org.pl/pl/wydarzenie/7302/x"}, today=TODAY)
    assert analyze_event_reservation(salon)["status"] == "unknown"


def test_osm_reservation_mapping_and_analyzer():
    overpass = {
        "elements": [
            {"type": "node", "id": 1, "lat": 54.35, "lon": 18.65, "tags": {
                "amenity": "restaurant", "name": "Bistro Wymagane", "opening_hours": "Mo-Su 12:00-22:00",
                "website": "https://bistro1.example.org", "reservation": "required", "phone": "+48 58 111 22 33"}},
            {"type": "node", "id": 2, "lat": 54.351, "lon": 18.651, "tags": {
                "amenity": "restaurant", "name": "Bistro Zalecane", "opening_hours": "Mo-Su 12:00-22:00",
                "website": "https://bistro2.example.org", "reservation": "recommended"}},
            {"type": "node", "id": 3, "lat": 54.352, "lon": 18.652, "tags": {
                "amenity": "restaurant", "name": "Bistro Możliwe", "opening_hours": "Mo-Su 12:00-22:00",
                "website": "https://bistro3.example.org", "reservation": "yes"}},
            {"type": "node", "id": 4, "lat": 54.353, "lon": 18.653, "tags": {
                "amenity": "restaurant", "name": "Bistro Bez", "opening_hours": "Mo-Su 12:00-22:00",
                "website": "https://bistro4.example.org", "reservation": "no"}},
            {"type": "node", "id": 5, "lat": 54.354, "lon": 18.654, "tags": {
                "amenity": "cafe", "name": "Kawiarnia Brak Danych", "opening_hours": "Mo-Su 09:00-20:00"}},
        ]
    }
    by_name = {a.name: a for a in build_attractions(overpass)}
    assert analyze_attraction_reservation(by_name["Bistro Wymagane"])["status"] == "required"
    assert analyze_attraction_reservation(by_name["Bistro Wymagane"])["contact_phone"] == "+48 58 111 22 33"
    assert analyze_attraction_reservation(by_name["Bistro Zalecane"])["status"] == "recommended"
    yes_res = analyze_attraction_reservation(by_name["Bistro Możliwe"])
    assert yes_res["status"] == "recommended" and yes_res["label"] == "Możliwa rezerwacja"
    assert analyze_attraction_reservation(by_name["Bistro Bez"])["status"] == "not_required"
    assert analyze_attraction_reservation(by_name["Kawiarnia Brak Danych"])["status"] == "unknown"


def test_events_attractions_and_plan_include_reservation_and_warnings(monkeypatch):
    ev_req = _make_event(
        "Warsztaty z zapisami",
        note="bezpłatny, zapisy",
        is_free=True,
        registration_url="https://forms.example.org/warsztaty",
        start_time=time(11, 0),
        end_time=time(12, 30),
    )
    attr_rec = build_attractions(
        {
            "elements": [
                {
                    "type": "node",
                    "id": 999,
                    "lat": 54.352,
                    "lon": 18.652,
                    "tags": {
                        "amenity": "restaurant",
                        "name": "Restauracja Testowa",
                        "opening_hours": "Mo-Su 10:00-22:00",
                        "website": "https://restauracja.example.org",
                        "reservation": "recommended",
                    },
                }
            ]
        }
    )[0]

    class SingleEventRepo:
        def list_active(self):
            return [ev_req]

    monkeypatch.setattr(attractions_store, "_cache", [attr_rec])
    app.dependency_overrides[_repository] = SingleEventRepo
    try:
        client = TestClient(app)
        ev_data = client.get("/api/events", params={"date": SAT.isoformat()}).json()["events"]
        assert ev_data[0]["reservation"]["status"] == "required"
        assert ev_data[0]["reservation"]["action_url"] == "https://forms.example.org/warsztaty"

        att_data = client.get("/api/attractions", params={"date": SAT.isoformat()}).json()["attractions"]
        assert att_data[0]["reservation"]["status"] == "recommended"
    finally:
        app.dependency_overrides.clear()

    # Planer dołącza reservation do przystanków i ostrzeżenie w warnings
    plan = plan_day(
        [ev_req],
        PlanRequest(start=(54.350, 18.650), start_name="Stare Miasto", day=SAT, time_from=time(10), time_to=time(18), max_items=2),
        None,
        None,
        [attr_rec],
    )
    event_item = next(i for i in plan["items"] if i["kind"] == "event")
    attr_item = next(i for i in plan["items"] if i["kind"] == "attraction")
    assert event_item["event"]["reservation"]["status"] == "required"
    assert attr_item["attraction"]["reservation"]["status"] == "recommended"
    assert any("Warsztaty z zapisami" in w and "rezerw" in w.lower() for w in plan["warnings"])
    assert any("Restauracja Testowa" in w and "rezerw" in w.lower() for w in plan["warnings"])
