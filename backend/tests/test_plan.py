"""Pogoda, "pod dachem" i planer dnia (C1 + C4) — offline, na syntetycznych wydarzeniach."""

import uuid
from datetime import date, time

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.event import Event, EventType
from app.routers.events import _repository
from app.services.indoor import classify
from app.services.planner import Mobility, PlanRequest, plan_day
from app.services.weather import parse_weatherapi

DAY = date(2026, 12, 5)
START = (54.3500, 18.6500)  # ok. Śródmieście


def event(title, start, *, end=None, lat=54.3510, lon=18.6510, price=None, free=None, place="Teatr Testowy",
          etype=EventType.SPEKTAKL, audience=None, day=DAY, **extra) -> Event:
    return Event(
        id=str(uuid.uuid5(uuid.NAMESPACE_URL, title)),
        title=title,
        start_date=day,
        start_time=start,
        end_time=end,
        location={"name": place, "city": "Gdańsk", "latitude": lat, "longitude": lon},
        price={"amount_min": price, "amount_max": price, "is_free": free},
        specification={"event_type": etype},
        audience=audience or [],
        source_name="test",
        source_url=f"https://example.org/{uuid.uuid5(uuid.NAMESPACE_URL, title)}",
        **extra,
    )


def weather_payload(rain_hours: set[int], snow_hours: set[int] = frozenset()) -> dict:
    return {"forecast": {"forecastday": [{
        "date": DAY.isoformat(),
        "hour": [{"time": f"{DAY} {h:02d}:00", "temp_c": -1.0 if h in snow_hours else 3.0,
                  "chance_of_rain": 90 if h in rain_hours else 0,
                  "will_it_rain": 1 if h in rain_hours else 0, "precip_mm": 1.2 if h in rain_hours else 0.0,
                  "chance_of_snow": 85 if h in snow_hours else 10,
                  "will_it_snow": 1 if h in snow_hours else 0, "snow_cm": 0.8 if h in snow_hours else 0.0,
                  "condition": {"text": "Śnieg" if h in snow_hours else "Deszcz" if h in rain_hours else "Pochmurno"}}
                 for h in range(24)],
    }]}}


def test_snow_counts_as_bad_weather():
    forecast = parse_weatherapi(weather_payload(set(), {9, 10}), DAY)
    assert forecast.bad_weather_between(time(10), time(11)) and not forecast.rain_periods()
    assert forecast.summary() == "Prawdopodobny śnieg: 09:00–11:00."
    mixed = parse_weatherapi(weather_payload({15, 16}, {9}), DAY)
    assert mixed.summary() == "Prawdopodobny śnieg: 09:00–10:00. Prawdopodobny deszcz: 15:00–17:00."
    assert parse_weatherapi(weather_payload(set()), DAY).summary() == "Bez opadów w prognozie."
    data = mixed.to_dict()
    assert data["bad_weather_periods"] == [{"from": "09:00", "to": "10:00"}, {"from": "15:00", "to": "17:00"}]
    assert data["hours"][9]["snowy"] is True and data["hours"][9]["chance_of_snow"] == 85


def test_snow_switches_plan_to_indoor():
    snow = parse_weatherapi(weather_payload(set(), {12, 13, 14}), DAY)
    plan = plan_day(EVENTS, request(), None, snow)
    assert "Koncert w parku" not in titles(plan)
    assert plan["weather"]["summary"].startswith("Prawdopodobny śnieg")


def request(**kwargs) -> PlanRequest:
    base = dict(start=START, start_name="Start", day=DAY, time_from=time(10), time_to=time(22), max_items=4)
    return PlanRequest(**{**base, **kwargs})


EVENTS = [
    event("Spektakl rano", time(11), end=time(12, 30), price=30),
    event("Koncert w parku", time(13), place="Park Oruński", etype=EventType.KONCERT, free=True, lat=54.3520, lon=18.6520),
    event("Film po południu", time(15), etype=EventType.FILM, price=20, place="Kino Testowe"),
    event("Drogi koncert wieczorem", time(19), etype=EventType.KONCERT, price=250, place="Filharmonia"),
    event("Daleko", time(14), place="Galeria Daleka", lat=54.40, lon=18.55, free=True),
    event("Online wykład", time(12), place="online", etype=EventType.SPOTKANIE, free=True),
]


# --- pogoda i "pod dachem" ----------------------------------------------------


def test_weather_rain_periods_and_summary():
    forecast = parse_weatherapi(weather_payload({15, 16, 17}), DAY)
    assert forecast.available and forecast.rainy_between(time(16), time(16, 30))
    assert not forecast.rainy_between(time(10), time(12))
    assert forecast.summary() == "Prawdopodobny deszcz: 15:00–18:00."
    assert parse_weatherapi(weather_payload(set()), date(2026, 12, 9)).available is False


def test_indoor_rules_with_basis():
    assert classify(EVENTS[0]) == (True, "miejsce: teatr")
    assert classify(EVENTS[1])[0] is False  # park
    assert classify(event("X", time(10), place="Molo w Brzeźnie", etype=EventType.KONCERT))[0] is False
    assert classify(event("X", time(10), place="Hol", etype=EventType.WYSTAVA)) == (True, "typ: wystawa")
    assert classify(event("X", time(10), place="Plac", etype=EventType.SPOTKANIE)) == (None, "brak danych")


# --- planer -------------------------------------------------------------------


def titles(plan: dict) -> list[str]:
    return [item["event"]["title"] for item in plan["items"] if item["kind"] == "event"]


def test_plan_has_no_overlaps_and_skips_online():
    plan = plan_day(EVENTS, request(), None, None)
    events = [i for i in plan["items"] if i["kind"] == "event"]
    assert "Online wykład" not in titles(plan)
    ends = [(i["start"], i["end"]) for i in events]
    assert all(a[1] <= b[0] for a, b in zip(ends, ends[1:]))  # bez nakładania
    koncert = next(i for i in events if i["event"]["title"] == "Koncert w parku")
    assert koncert["end_time_estimated"] is True and koncert["end"] == "15:00"  # szacowane 2 h, jawnie
    assert any(i["kind"] == "travel" for i in plan["items"])


def test_budget_and_cheaper_modifier():
    plan = plan_day(EVENTS, request(budget=40), None, None)
    assert "Drogi koncert wieczorem" not in titles(plan)
    assert plan["totals"]["known_cost"] <= 40
    free = plan_day(EVENTS, request(modifiers=["cheaper"]), None, None)
    assert titles(free) == ["Koncert w parku"]


def test_no_evening_and_closer_modifiers():
    no_evening = plan_day(EVENTS, request(budget=1000, modifiers=["no_evening"]), None, None)
    assert "Drogi koncert wieczorem" not in titles(no_evening)
    assert no_evening["applied"]["time_to"] == "18:00"
    closer = plan_day(EVENTS, request(time_from=time(13, 30), modifiers=["closer"]), None, None)
    assert "Daleko" not in titles(closer)  # dojazd > 20 min


def test_rain_switches_to_indoor_and_offers_alternatives():
    rain = parse_weatherapi(weather_payload({12, 13, 14}), DAY)
    plan = plan_day(EVENTS, request(), None, rain)
    assert "Koncert w parku" not in titles(plan)  # w deszczu tylko pod dachem
    assert plan["weather"]["summary"].startswith("Prawdopodobny deszcz")
    dry = plan_day(EVENTS, request(), None, parse_weatherapi(weather_payload(set()), DAY))
    assert "Koncert w parku" in titles(dry)


def test_exclude_and_keep_for_replacement():
    first = plan_day(EVENTS, request(), None, None)
    dropped = first["items"][-1]["event"]["id"] if first["items"][-1]["kind"] == "event" else None
    kept = [i["event"]["id"] for i in first["items"] if i["kind"] == "event" and i["event"]["id"] != dropped]
    second = plan_day(EVENTS, request(exclude_event_ids=[dropped], keep_event_ids=kept), None, None)
    assert dropped not in [i["event"]["id"] for i in second["items"] if i["kind"] == "event"]


def test_kept_evening_event_leaves_room_for_earlier_items():
    evening = next(e for e in EVENTS if e.title == "Drogi koncert wieczorem")
    plan = plan_day(EVENTS, request(time_from=time(14), time_to=time(22), keep_event_ids=[str(evening.id)]),
                    None, None)
    events = [i for i in plan["items"] if i["kind"] == "event"]
    assert titles(plan)[-1] == "Drogi koncert wieczorem"
    assert len(events) >= 2 and all(i["start"] < "19:00" for i in events[:-1])
    assert all(a["end"] <= b["start"] for a, b in zip(events, events[1:]))
    assert not any(w.startswith("Nie zmieściło się") for w in plan["warnings"])


def test_kept_event_that_cannot_fit_is_reported():
    morning = next(e for e in EVENTS if e.title == "Spektakl rano")
    plan = plan_day(EVENTS, request(time_from=time(14), keep_event_ids=[str(morning.id)]), None, None)
    assert "Spektakl rano" not in titles(plan)
    assert "Nie zmieściło się w planie: Spektakl rano" in plan["warnings"]


def test_empty_plan_explains_why():
    plan = plan_day(EVENTS, request(time_from=time(23), time_to=time(23, 30)), None, None)
    assert plan["items"] == [] and plan["warnings"]


# --- API ----------------------------------------------------------------------


class Repo:
    def list_active(self):
        return EVENTS


@pytest.fixture
def client():
    app.dependency_overrides[_repository] = Repo
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_plan_endpoint_roundtrip_with_modifier(client):
    body = {"start": {"lat": START[0], "lon": START[1], "name": "Dom"}, "date": DAY.isoformat(),
            "time_from": "10:00", "time_to": "22:00", "weather_aware": False}
    first = client.post("/api/plan", json=body)
    assert first.status_code == 200, first.text
    data = first.json()
    assert data["start"]["name"] == "Dom" and data["summary"].startswith("Plan na 05.12")
    again = client.post("/api/plan", json={**data["request"], "modifiers": ["no_evening"]}).json()
    assert again["applied"]["time_to"] == "18:00"
    mods = client.get("/api/plan/modifiers").json()["modifiers"]
    assert {"closer", "no_evening"} <= {m["id"] for m in mods}


def test_plan_endpoint_validation(client):
    assert client.post("/api/plan", json={"start": {}}).status_code == 422
    body = {"start": {"lat": 54.35, "lon": 18.65}, "time_from": "18:00", "time_to": "10:00"}
    assert client.post("/api/plan", json=body).status_code == 422
