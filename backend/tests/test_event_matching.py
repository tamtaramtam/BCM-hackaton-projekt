import uuid

from app.models.event import AudienceTag, Event, EventGenre, EventType
from app.models.user import AccessibilityNeed, AgeRange, Interest, ProfilePreferences
from app.services.event_matching import rank_events


def make_event(title: str, **overrides) -> Event:
    data = {
        "id": uuid.uuid4(),
        "title": title,
        "source_name": "test",
        "source_url": "https://example.com/event",
    }
    return Event(**{**data, **overrides})


def test_rank_events_uses_known_profile_and_event_signals():
    preferences = ProfilePreferences(
        age_range=AgeRange.AGE_18_25,
        interests=[Interest.MUZYKA, Interest.SPORT, Interest.KULTURA],
        accessibility_needs=[AccessibilityNeed.BEZ_SCHODOW],
    )
    concert = make_event(
        "Koncert",
        specification={"event_type": EventType.KONCERT, "genres": [EventGenre.POP]},
        audience=[AudienceTag.STUDENCI],
        accessibility_notes="Wejście bez schodów.",
        price={"is_free": True},
    )
    exhibition = make_event(
        "Wystawa dla dzieci",
        specification={"event_type": EventType.WYSTAVA},
        audience=[AudienceTag.DZIECI],
    )

    ranked = rank_events([exhibition, concert], preferences)

    assert [item.event.title for item in ranked] == ["Koncert", "Wystawa dla dzieci"]
    assert ranked[0].score == 84
    assert ranked[1].score == 24
    assert "Zainteresowania: Muzyka, Kultura" in ranked[0].reasons
    assert "Udogodnienia: Unikam schodów" in ranked[0].reasons
    assert "Wstęp wolny" in ranked[0].reasons


def test_unknown_event_fields_do_not_create_personalized_score():
    preferences = ProfilePreferences(
        age_range=AgeRange.AGE_26_40,
        interests=[Interest.MUZYKA, Interest.SPORT, Interest.KULTURA],
    )
    unclassified = make_event("Wydarzenie", specification={"event_type": EventType.INNE})

    recommendation = rank_events([unclassified], preferences)[0]

    assert recommendation.score == 0
    assert recommendation.reasons == []


def test_paid_event_preference_keeps_only_confirmed_free_events():
    preferences = ProfilePreferences(
        interests=[Interest.MUZYKA, Interest.SPORT, Interest.KULTURA],
        include_paid_events=False,
    )
    free_event = make_event("Free", price={"is_free": True})
    paid_event = make_event("Paid", price={"is_free": False})
    unknown_price_event = make_event("Unknown price")

    ranked = rank_events(
        [paid_event, unknown_price_event, free_event],
        preferences,
    )

    assert [item.event.title for item in ranked] == ["Free"]
