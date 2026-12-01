"""Deterministic event ranking based on the user's known preferences."""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from datetime import date

from app.models.event import AudienceTag, Event, EventGenre, EventType
from app.models.labels import ACCESSIBILITY_LABELS, AGE_RANGE_LABELS, INTEREST_LABELS
from app.models.user import AccessibilityNeed, AgeRange, Interest, ProfilePreferences

WEIGHTS = {
    "interests": 50,
    "audience": 20,
    "accessibility": 20,
    "price": 10,
}

TYPE_INTERESTS: dict[EventType, set[Interest]] = {
    EventType.KONCERT: {Interest.MUZYKA, Interest.KULTURA},
    EventType.SPEKTAKL: {Interest.KULTURA, Interest.TEATR},
    EventType.WYSTAVA: {Interest.KULTURA},
    EventType.WARSZTAT: {Interest.KULTURA},
    EventType.SPOTKANIE: {Interest.KULTURA, Interest.SPOTKANIA},
    EventType.SPORT: {Interest.SPORT},
    EventType.RODZINNE: {Interest.RODZINA},
    EventType.FILM: {Interest.KULTURA, Interest.KINO},
    EventType.FESTIWAL: {Interest.KULTURA},
    EventType.SPACER: {Interest.SPACERY, Interest.NATURA},
}

GENRE_INTERESTS: dict[EventGenre, set[Interest]] = {
    EventGenre.ROCK: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.POP: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.JAZZ: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.KLASYCZNA: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.HIPHOP: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.ELEKTRONICZNA: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.FOLK: {Interest.MUZYKA, Interest.KULTURA},
    EventGenre.DRAMAT: {Interest.KULTURA},
    EventGenre.ROMANS: {Interest.KULTURA, Interest.LITERATURA},
    EventGenre.KRYMINAL: {Interest.KULTURA, Interest.LITERATURA},
    EventGenre.KOMEDIA: {Interest.KULTURA},
    EventGenre.THRILLER: {Interest.KULTURA},
    EventGenre.FANTASY: {Interest.KULTURA, Interest.LITERATURA},
    EventGenre.REPORTAZ: {Interest.KULTURA, Interest.LITERATURA},
    EventGenre.POEZJA: {Interest.KULTURA, Interest.LITERATURA},
    EventGenre.EDUKACJA: {Interest.EDUKACJA},
    EventGenre.HISTORIA: {Interest.KULTURA, Interest.EDUKACJA},
    EventGenre.SZTUKA: {Interest.KULTURA},
    EventGenre.DLA_DZIECI: {Interest.RODZINA},
}

TEXT_INTERESTS: dict[Interest, tuple[str, ...]] = {
    Interest.MUZYKA: ("muzyk", "koncert", "jazz", "rock", "pop", "opera"),
    Interest.SPORT: ("sport", "mecz", "trening", "turniej", "biegan", "rower"),
    Interest.KULTURA: (
        "kultur",
        "wystaw",
        "teatr",
        "spektakl",
        "film",
        "kino",
        "festiwal",
    ),
    Interest.LITERATURA: (
        "literatur",
        "książk",
        "ksiazk",
        "poezj",
        "czyteln",
    ),
    Interest.KINO: ("film", "kino", "seans"),
    Interest.TANIEC: ("taniec", "balet", "salsa", "tango"),
    Interest.TEATR: ("teatr", "spektakl", "scenicz"),
    Interest.RODZINA: ("rodzin", "dla dzieci", "dziecięc", "dzieciec"),
    Interest.REKODZIELLO: (
        "rękodziel",
        "rekodziel",
        "ceramik",
        "warsztat plastycz",
    ),
    Interest.NATURA: ("natura", "przyrod", "park", "las", "zielon", "plener"),
    Interest.JEDZENIE: ("jedzen", "kulin", "degust", "gastronom", "food", "smak"),
    Interest.EDUKACJA: ("edukac", "nauk", "wykład", "wyklad", "lekcj", "szkolen"),
    Interest.SPOTKANIA: ("spotkan", "dyskus", "debat", "meetup"),
    Interest.SPACERY: ("spacer", "wyciecz", "przechadzk"),
}

AGE_AUDIENCES: dict[AgeRange, set[AudienceTag]] = {
    AgeRange.UNDER_18: {AudienceTag.DZIECI, AudienceTag.MLODZIEZ},
    AgeRange.AGE_18_25: {AudienceTag.DOROSLI, AudienceTag.STUDENCI},
    AgeRange.AGE_26_40: {AudienceTag.DOROSLI},
    AgeRange.AGE_41_59: {AudienceTag.DOROSLI},
    AgeRange.AGE_60_PLUS: {AudienceTag.DOROSLI, AudienceTag.SENIORZY},
}

ACCESSIBILITY_TERMS: dict[AccessibilityNeed, tuple[str, ...]] = {
    AccessibilityNeed.MOBILNOSC: (
        "dostęp bez barier",
        "dostep bez barier",
        "podjazd",
        "winda",
    ),
    AccessibilityNeed.WZROK: ("audiodeskrypc", "brajl", "tyflograf", "kontrast"),
    AccessibilityNeed.SLUCH: (
        "pętla indukcyjna",
        "petla indukcyjna",
        "napisy",
        "język migowy",
        "jezyk migowy",
        "pjm",
    ),
    AccessibilityNeed.WOZEK: (
        "wózek",
        "wozek",
        "podjazd",
        "bez barier",
        "winda",
    ),
    AccessibilityNeed.BEZ_SCHODOW: (
        "bez schodów",
        "bez schodow",
        "podjazd",
        "winda",
    ),
    AccessibilityNeed.LATWY_JEZYK: (
        "łatwy język",
        "latwy jezyk",
        "prosty język",
        "prosty jezyk",
        "easy to read",
    ),
    AccessibilityNeed.CISZA: (
        "cicha strefa",
        "strefa ciszy",
        "spokojna przestrzeń",
        "spokojna przestrzen",
    ),
}

DISCOUNT_TERMS = ("ulgow", "zniżk", "znizk", "rabat")


@dataclass(frozen=True)
class EventRecommendation:
    event: Event
    score: int
    reasons: list[str]


def _normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def _event_interests(event: Event) -> tuple[set[Interest], bool]:
    interests: set[Interest] = set()
    if event.specification.event_type != EventType.INNE:
        interests.update(TYPE_INTERESTS.get(event.specification.event_type, set()))

    for genre in event.specification.genres:
        interests.update(GENRE_INTERESTS.get(genre, set()))

    if set(event.audience) & {AudienceTag.DZIECI, AudienceTag.RODZINY}:
        interests.add(Interest.RODZINA)

    text = _normalize(
        " ".join(
            [
                event.title,
                event.description or "",
                event.category or "",
                " ".join(event.specification.tags),
                " ".join(event.attractions),
            ]
        )
    )
    for interest, terms in TEXT_INTERESTS.items():
        if any(_normalize(term) in text for term in terms):
            interests.add(interest)

    has_classification = (
        event.specification.event_type != EventType.INNE
        or bool(event.specification.genres)
        or bool(event.specification.tags)
        or bool(event.category)
        or bool(interests)
    )
    return interests, has_classification


def _accessibility_matches(event: Event) -> set[AccessibilityNeed]:
    if not event.accessibility_notes:
        return set()
    notes = _normalize(event.accessibility_notes)
    return {
        need
        for need, terms in ACCESSIBILITY_TERMS.items()
        if any(_normalize(term) in notes for term in terms)
    }


def _price_match(event: Event, preferences: ProfilePreferences) -> tuple[int, str] | None:
    if event.price.is_free is True:
        return 100, "Wstęp wolny"

    if preferences.discounts and event.price.note:
        note = _normalize(event.price.note)
        if any(_normalize(term) in note for term in DISCOUNT_TERMS):
            return 100, "Źródło wspomina o cenie ulgowej"
    return None


def _event_score(event: Event, preferences: ProfilePreferences) -> tuple[int, list[str]]:
    weighted_scores: list[tuple[int, int]] = []
    reasons: list[str] = []

    event_interests, has_interest_data = _event_interests(event)
    if preferences.interests and has_interest_data:
        matched = set(preferences.interests) & event_interests
        interest_score = round(100 * len(matched) / len(preferences.interests))
        weighted_scores.append((interest_score, WEIGHTS["interests"]))
        if matched:
            labels = ", ".join(INTEREST_LABELS[interest] for interest in preferences.interests if interest in matched)
            reasons.append(f"Zainteresowania: {labels}")

    if preferences.age_range is not None and event.audience:
        compatible = (
            AudienceTag.WSZYSCY in event.audience
            or bool(AGE_AUDIENCES[preferences.age_range] & set(event.audience))
        )
        weighted_scores.append((100 if compatible else 0, WEIGHTS["audience"]))
        if compatible:
            reasons.append(f"Odpowiednia grupa odbiorców: {AGE_RANGE_LABELS[preferences.age_range]}")

    if preferences.accessibility_needs:
        available = _accessibility_matches(event)
        matched_needs = set(preferences.accessibility_needs) & available
        if matched_needs:
            accessibility_score = round(100 * len(matched_needs) / len(preferences.accessibility_needs))
            weighted_scores.append((accessibility_score, WEIGHTS["accessibility"]))
            labels = ", ".join(
                ACCESSIBILITY_LABELS[need]
                for need in preferences.accessibility_needs
                if need in matched_needs
            )
            reasons.append(f"Udogodnienia: {labels}")

    price_match = _price_match(event, preferences)
    if price_match is not None:
        price_score, reason = price_match
        weighted_scores.append((price_score, WEIGHTS["price"]))
        reasons.append(reason)

    total_weight = sum(weight for _, weight in weighted_scores)
    score = round(sum(value * weight for value, weight in weighted_scores) / total_weight) if total_weight else 0
    return score, reasons


def rank_events(events: list[Event], preferences: ProfilePreferences) -> list[EventRecommendation]:
    ranked = []
    for event in events:
        if not preferences.include_paid_events and event.price.is_free is not True:
            continue
        score, reasons = _event_score(event, preferences)
        ranked.append(EventRecommendation(event=event, score=score, reasons=reasons))

    return sorted(
        ranked,
        key=lambda recommendation: (
            -recommendation.score,
            recommendation.event.start_date or date.max,
            recommendation.event.title.casefold(),
        ),
    )
