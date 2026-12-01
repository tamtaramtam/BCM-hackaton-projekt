"""Testy dostępności i barier (C3): parser faktów ze źródła, negacje, OSM, API i planer."""

from datetime import date, time
import uuid

import pytest
from fastapi.testclient import TestClient

from app.attractions import store
from app.attractions.build import build
from app.main import app
from app.models.event import Event, EventType
from app.models.user import ProfilePreferences
from app.routers.events import _repository
from app.services.accessibility import analyze_notes, analyze_osm_tags, has_mobility_barrier, status_map
from app.services.planner import plan_day
from app.services.profile_mapping import effects_from_profile, score_and_reasons
from tests.test_plan import DAY, START, event, request


def test_empty_notes_return_all_four_core_barriers_as_unknown():
    summary = analyze_notes(None, "Trójmiasto.pl")
    assert summary["has_data"] is False
    assert summary["raw"] is None
    assert [item["key"] for item in summary["core"]] == ["stairs", "elevator", "toilet", "hearing_loop"]
    assert all(item["status"] == "unknown" and item["text"] == "brak danych" for item in summary["core"])
    assert summary["extras"] == []


def test_gak_positive_facts_and_negations_parsed_truthfully():
    notes = (
        "Budynek nie posiada barier architektonicznych w postaci schodów ani wysokich progów. "
        "Sala widowiskowa jest dostępna dla osób z alternatywną motoryką. "
        "Istnieje możliwość podłączenia mobilnej pętli indukcyjnej oraz udostępnienia słuchawek wyciszających. "
        "W budynku znajduje się toaleta dla osób z niepełnosprawnością ruchową oraz przewijak. "
        "Brak wyznaczonych miejsc parkingowych."
    )
    summary = analyze_notes(notes, "Gdański Archipelag Kultury")
    statuses = status_map(summary)
    assert summary["has_data"] is True
    assert statuses["stairs"] == "available"
    assert statuses["elevator"] == "unknown"  # nie wspomniano o windzie -> brak danych!
    assert statuses["toilet"] == "available"
    assert statuses["hearing_loop"] == "available"
    assert statuses["wheelchair"] == "available"
    assert statuses["quiet_support"] == "available"
    assert statuses["changing_table"] == "available"
    assert statuses["accessible_parking"] == "barrier"
    assert has_mobility_barrier(summary) is False


def test_negated_barriers_never_become_false_positives():
    notes = (
        "Filmy zagraniczne wyświetlane są w wersji z polskimi napisami i oryginalnym dźwiękiem. "
        "Brak audiodeskrypcji i tłumaczenia PJM. "
        "Sala, w której odbywają się seanse, znajduje się na piętrze, bez windy. "
        "Brak udogodnień dla osób z alternatywną motoryką."
    )
    summary = analyze_notes(notes, "Gdański Archipelag Kultury")
    statuses = status_map(summary)
    assert statuses["stairs"] == "barrier"
    assert statuses["elevator"] == "barrier"
    assert statuses["toilet"] == "unknown"
    assert statuses["hearing_loop"] == "unknown"
    assert statuses["wheelchair"] == "barrier"
    assert statuses["sign_language"] == "barrier"
    assert statuses["audio_description"] == "barrier"
    assert statuses["captions"] == "available"
    assert has_mobility_barrier(summary) is True


def test_partial_access_and_dom_literatury_stairs():
    partial = analyze_notes(
        "Wernisaż odbędzie się w sali klubowej na parterze, która jest dostępna dla osób z alternatywną motoryką. "
        "Wystawa znajduje się w galerii na piętrze, do której nie ma dostępu dla osób z alternatywną motoryką. "
        "W budynku znajduje się toaleta dla osób ze szczególnymi potrzebami."
    )
    assert status_map(partial)["stairs"] == "limited"
    assert status_map(partial)["wheelchair"] == "limited"
    assert status_map(partial)["toilet"] == "available"

    dom = analyze_notes(
        "Wejście do Domu Literatury jest bardzo wąskie, a w budynku znajdują się schody. "
        "Miejsce nie jest dostępne dla osób z alternatywną motoryką. "
        "Brak rozwiązań dla osób z niepełnosprawnościami sensorycznymi."
    )
    assert status_map(dom)["stairs"] == "barrier"
    assert status_map(dom)["wheelchair"] == "barrier"
    assert status_map(dom)["sensory"] == "barrier"


def test_nck_contact_boilerplate_without_amenities_stays_unknown():
    boilerplate = (
        "Osoby ze szczególnymi potrzebami, proszone są o wcześniejsze zgłoszenie chęci udziału w wydarzeniu "
        "oraz kontakt na adres mailowy: sekretariat@nck.org.pl. Deklaracja dostępności."
    )
    summary = analyze_notes(boilerplate, "Nadbałtyckie Centrum Kultury")
    assert summary["has_data"] is False
    assert all(item["status"] == "unknown" for item in summary["core"])
    assert summary["raw"] == boilerplate


def test_osm_tags_extract_only_explicit_facts():
    overpass = {
        "elements": [
            {
                "type": "node",
                "id": 10,
                "lat": 54.35,
                "lon": 18.65,
                "tags": {
                    "tourism": "museum",
                    "name": "Muzeum z pełnymi tagami",
                    "wheelchair": "yes",
                    "toilets:wheelchair": "yes",
                    "elevator": "yes",
                    "hearing_loop": "yes",
                },
            },
            {
                "type": "node",
                "id": 11,
                "lat": 54.351,
                "lon": 18.651,
                "tags": {
                    "tourism": "viewpoint",
                    "name": "Wieża widokowa",
                    "step_count": "147",
                    "ramp": "no",
                },
            },
        ]
    }
    by_name = {a.name: a for a in build(overpass)}
    museum = by_name["Muzeum z pełnymi tagami"]
    museum_acc = analyze_osm_tags(museum.osm_accessibility_tags, wheelchair=museum.wheelchair, notes=museum.accessibility_notes)
    assert status_map(museum_acc) == {
        "stairs": "available",
        "elevator": "available",
        "toilet": "available",
        "hearing_loop": "available",
        "wheelchair": "available",
    }

    tower = by_name["Wieża widokowa"]
    tower_acc = analyze_osm_tags(tower.osm_accessibility_tags, wheelchair=tower.wheelchair, notes=tower.accessibility_notes)
    assert status_map(tower_acc)["stairs"] == "barrier"
    assert "147" in tower_acc["core"][0]["text"]
    assert status_map(tower_acc)["elevator"] == "unknown"
    assert status_map(tower_acc)["toilet"] == "unknown"
    assert status_map(tower_acc)["hearing_loop"] == "unknown"


def test_profile_scoring_and_planner_respect_negated_barriers():
    blocked = event(
        "Seans na piętrze bez windy",
        time(12),
        end=time(13, 30),
        etype=EventType.FILM,
        free=True,
        place="Kino na piętrze",
        accessibility_notes="Brak audiodeskrypcji i tłumaczenia PJM. Sala znajduje się na piętrze, bez windy.",
    )
    accessible = event(
        "Spotkanie na parterze",
        time(12),
        end=time(13, 30),
        etype=EventType.SPOTKANIE,
        free=True,
        place="Stacja Orunia",
        accessibility_notes="Podjazd dla wózków. Na parterze dostępna jest toaleta dla OzN. W budynku jest pętla indukcyjna.",
    )

    hearing_effects = effects_from_profile(ProfilePreferences(accessibility_needs=["sluch"]))
    _, blocked_reasons = score_and_reasons(blocked, None, hearing_effects)
    assert blocked_reasons == []  # "Brak ... PJM" nie może dać powodu!

    sight_effects = effects_from_profile(ProfilePreferences(accessibility_needs=["wzrok"]))
    _, sight_reasons = score_and_reasons(blocked, None, sight_effects)
    assert sight_reasons == []  # "Brak audiodeskrypcji" nie może dać powodu!

    wheelchair_effects = effects_from_profile(ProfilePreferences(accessibility_needs=["wózek"]))
    plan = plan_day([blocked, accessible], request(profile=wheelchair_effects), None, None)
    event_items = [i for i in plan["items"] if i["kind"] == "event"]
    assert [i["event"]["title"] for i in event_items] == ["Spotkanie na parterze"]
    assert event_items[0]["event"]["accessibility"]["has_data"] is True


def test_events_api_returns_accessibility_and_supports_barrier_filters():
    events = [
        Event(
            id=str(uuid.uuid4()),
            title="Wydarzenie dostępne",
            start_date=date(2026, 12, 5),
            start_time=time(12, 0),
            location={"name": "GAK", "city": "Gdańsk"},
            source_name="GAK",
            source_url="https://gak.gda.pl/a",
            accessibility_notes="Podjazd dla wózków. Toaleta dla OzN. Pętla indukcyjna.",
        ),
        Event(
            id=str(uuid.uuid4()),
            title="Wydarzenie ze schodami",
            start_date=date(2026, 12, 5),
            start_time=time(14, 0),
            location={"name": "Kamienica", "city": "Gdańsk"},
            source_name="GAK",
            source_url="https://gak.gda.pl/b",
            accessibility_notes="W budynku znajdują się schody, bez windy. Brak PJM.",
        ),
        Event(
            id=str(uuid.uuid4()),
            title="Wydarzenie bez opisu",
            start_date=date(2026, 12, 5),
            start_time=time(16, 0),
            location={"name": "Klub", "city": "Gdańsk"},
            source_name="Trójmiasto.pl",
            source_url="https://trojmiasto.pl/c",
        ),
    ]

    class Repo:
        def list_active(self):
            return events

    app.dependency_overrides[_repository] = Repo
    try:
        client = TestClient(app)
        all_resp = client.get("/api/events", params={"date": "2026-12-05"}).json()["events"]
        by_title = {e["title"]: e for e in all_resp}
        assert by_title["Wydarzenie bez opisu"]["accessibility"]["has_data"] is False
        assert by_title["Wydarzenie dostępne"]["accessibility"]["has_data"] is True

        step_free = client.get("/api/events", params={"date": "2026-12-05", "step_free": True}).json()["events"]
        assert [e["title"] for e in step_free] == ["Wydarzenie dostępne"]

        loop = client.get("/api/events", params={"date": "2026-12-05", "hearing_loop": True}).json()["events"]
        assert [e["title"] for e in loop] == ["Wydarzenie dostępne"]

        toilet = client.get("/api/events", params={"date": "2026-12-05", "accessible_toilet": True}).json()["events"]
        assert [e["title"] for e in toilet] == ["Wydarzenie dostępne"]
    finally:
        app.dependency_overrides.clear()


def test_attractions_api_includes_structured_accessibility(monkeypatch):
    attractions = build(
        {
            "elements": [
                {
                    "type": "node",
                    "id": 99,
                    "lat": 54.35,
                    "lon": 18.65,
                    "tags": {
                        "tourism": "museum",
                        "name": "Muzeum Dostępne",
                        "opening_hours": "Mo-Su 10:00-18:00",
                        "wheelchair": "yes",
                        "toilets:wheelchair": "yes",
                    },
                }
            ]
        }
    )
    monkeypatch.setattr(store, "_cache", attractions)
    client = TestClient(app)
    resp = client.get("/api/attractions", params={"date": "2026-12-05"}).json()
    item = resp["attractions"][0]
    assert item["accessibility"]["has_data"] is True
    assert status_map(item["accessibility"])["toilet"] == "available"
    assert status_map(item["accessibility"])["hearing_loop"] == "unknown"
