"""Profil użytkownika -> plan dnia (punkt 5): twarde i miękkie reguły, powody, pierwszeństwo zapytania."""

from datetime import time

import pytest
from fastapi.testclient import TestClient

from app.attractions.build import KIND_LABELS
from app.main import app
from app.models.event import AudienceTag, EventType
from app.models.user import Interest, ProfilePreferences
from app.routers.events import _repository
from app.services.planner import plan_day
from app.services.profile_mapping import (
    INTEREST_LABELS,
    INTEREST_MATCH,
    effects_from_profile,
    route_mode_bonus,
    score_and_reasons,
)
from tests.test_plan import DAY, START, event, request

EVENTS = [
    event("Koncert jazzowy", time(12), end=time(13, 30), etype=EventType.KONCERT, price=20, place="Filharmonia"),
    event("Wieczór poezji dla seniorów", time(12), end=time(13, 30), etype=EventType.SPOTKANIE, free=True,
          place="Biblioteka Testowa", audience=[AudienceTag.SENIORZY],
          accessibility_notes="Udogodnienia: pętla indukcyjna, parter"),
    event("Warsztaty ceramiki", time(12), end=time(13, 30), etype=EventType.WARSZTAT, price=30, place="Dom Kultury"),
]


def profile(**kwargs) -> ProfilePreferences:
    return ProfilePreferences(**kwargs)


def first_title(plan: dict) -> str:
    return next(i["event"]["title"] for i in plan["items"] if i["kind"] == "event")


def test_effects_hard_rules():
    wheelchair = effects_from_profile(profile(accessibility_needs=["wózek"]))
    assert (wheelchair.wheelchair, wheelchair.walk_speed, wheelchair.max_walk_m, wheelchair.max_transfers) == (True, "slow", 400, 1)
    assert wheelchair.accessible_places_only
    senior = effects_from_profile(profile(age_range="60_plus", interests=["kultura", "muzyka", "spacery"]))
    assert senior.max_items == 2 and AudienceTag.SENIORZY in senior.audience
    assert effects_from_profile(profile(preferred_transport="pieszo")).walk_only
    bike = effects_from_profile(profile(preferred_transport="rower"))
    assert bike.notes and "rowerem" in bike.notes[0]
    assert effects_from_profile(profile(profile_skipped=True, accessibility_needs=["wózek"])).wheelchair is False
    assert effects_from_profile(None).applied() == {}


def test_reasons_come_only_from_source_data():
    effects = effects_from_profile(profile(age_range="60_plus", accessibility_needs=["sluch"],
                                           interests=["muzyka", "spotkania", "kultura"]))
    _, poetry = score_and_reasons(EVENTS[1], None, effects)
    assert "dla seniorów (wg źródła)" in poetry
    assert "pętla indukcyjna / PJM wg źródła" in poetry
    assert any(r.startswith("pasuje do zainteresowań: spotkania") for r in poetry)
    _, jazz = score_and_reasons(EVENTS[0], None, effects)
    assert jazz == ["pasuje do zainteresowań: muzyka"]  # brak opisu dostępności w źródle -> brak powodu


def test_interests_change_order_not_availability():
    music = plan_day(EVENTS, request(profile=effects_from_profile(profile(interests=["muzyka", "sport", "natura"]))), None, None)
    crafts = plan_day(EVENTS, request(profile=effects_from_profile(profile(interests=["rekodzielo", "sport", "natura"]))), None, None)
    assert first_title(music) == "Koncert jazzowy"
    assert first_title(crafts) == "Warsztaty ceramiki"
    item = next(i for i in crafts["items"] if i["kind"] == "event")
    assert "pasuje do zainteresowań: rękodzieło" in item["match_reasons"]


def test_quiet_profile_avoids_concerts():
    quiet = plan_day(EVENTS, request(profile=effects_from_profile(profile(accessibility_needs=["cisza"]))), None, None)
    assert first_title(quiet) != "Koncert jazzowy"


def test_simple_language_summary_and_discount_note():
    effects = effects_from_profile(profile(accessibility_needs=["latwy_jezyk"], discounts=["senior"]))
    plan = plan_day(EVENTS, request(profile=effects, max_items=effects.max_items), None, None)
    assert plan["summary"].startswith("Twój plan na 05.12.")
    assert any("ulga seniora" in w for w in plan["warnings"])
    assert plan["applied_profile"]["simple_language"] is True


def test_route_mode_preference():
    effects = effects_from_profile(profile(preferred_transport="tramwaj"))
    assert route_mode_bonus({"modes": ["tram"]}, effects) < 0 < route_mode_bonus({"modes": ["bus"]}, effects)
    assert route_mode_bonus({"modes": []}, effects) == 0


class Repo:
    def list_active(self):
        return EVENTS


@pytest.fixture
def client():
    app.dependency_overrides[_repository] = Repo
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_api_profile_and_explicit_override(client):
    base = {"start": {"lat": START[0], "lon": START[1]}, "date": DAY.isoformat(), "time_from": "10:00",
            "time_to": "18:00", "weather_aware": False, "include_attractions": False,
            "profile": {"accessibility_needs": ["wózek"], "age_range": "60_plus"}}
    data = client.post("/api/plan", json=base).json()
    assert data["applied_profile"]["wheelchair"] is True and data["applied_profile"]["max_transfers"] == 1
    assert "mobility" not in data["request"]  # odesłanie z modyfikatorem nie nadpisze profilu domyślnymi

    again = client.post("/api/plan", json={**data["request"], "modifiers": ["no_evening"]}).json()
    assert again["applied_profile"]["wheelchair"] is True and again["applied"]["time_to"] == "18:00"

    explicit = client.post("/api/plan", json={**base, "mobility": {"max_transfers": 3}, "max_items": 3}).json()
    assert explicit["applied"]["max_transfers"] == 3 and explicit["applied"]["max_items"] == 3


def test_every_interest_has_label_and_valid_match_rule():
    all_interests = set(Interest)
    assert set(INTEREST_LABELS) == all_interests
    assert set(INTEREST_MATCH) == all_interests
    for interest, (_, _, kinds, _) in INTEREST_MATCH.items():
        unknown = kinds - set(KIND_LABELS)
        assert not unknown, f"{interest} odwołuje się do nieznanych kategorii OSM: {unknown}"


def test_api_plan_handles_all_interests_including_teatr(client):
    theatre_event = event("Spektakl wieczorny", time(12), end=time(13, 30), etype=EventType.SPEKTAKL, place="Teatr")
    effects = effects_from_profile(profile(interests=["teatr", "film", "muzea"]))
    bonus, reasons = score_and_reasons(theatre_event, None, effects)
    assert bonus < 0
    assert "pasuje do zainteresowań: teatr" in reasons

    body = {
        "start": {"lat": START[0], "lon": START[1]},
        "date": DAY.isoformat(),
        "time_from": "10:00",
        "time_to": "18:00",
        "weather_aware": False,
        "include_attractions": False,
        "profile": {"interests": [i.value for i in Interest]},
    }
    response = client.post("/api/plan", json=body)
    assert response.status_code == 200
    data = response.json()
    assert "teatr" in data["applied_profile"]["interests"]
    assert len(data["applied_profile"]["interests"]) == len(Interest)
