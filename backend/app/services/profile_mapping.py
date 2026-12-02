"""Profil użytkownika (onboarding) -> ustawienia i punktacja planu dnia.

Dwa rodzaje reguł:
- twarde (np. wózek -> tylko kursy przystosowane, krótkie dojścia; pieszo -> bez komunikacji),
- miękkie (zainteresowania, wiek, cisza, słuch) — tylko zmieniają kolejność propozycji.

Dopasowanie używa WYŁĄCZNIE danych ze źródła (typ wydarzenia, odbiorcy, opis dostępności z NCK/GAK,
tagi OSM). Nic nie dopisujemy: "pętla indukcyjna" punktuje tylko, gdy źródło ją wymienia.
Ulgi nie zmieniają cen — to tylko informacja "sprawdź u organizatora".
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.models.event import AudienceTag, Event, EventType
from app.models.user import AccessibilityNeed, AgeRange, DiscountBenefit, Interest, ProfilePreferences, TransportPreference
from app.services.accessibility import analyze_notes, has_mobility_barrier, status_map

INTEREST_LABELS: dict[Interest, str] = {
    Interest.MUZYKA: "muzyka", Interest.SPORT: "sport", Interest.KULTURA: "kultura", Interest.RODZINA: "rodzina",
    Interest.REKODZIELLO: "rękodzieło", Interest.NATURA: "natura", Interest.JEDZENIE: "jedzenie",
    Interest.EDUKACJA: "edukacja", Interest.SPOTKANIA: "spotkania", Interest.SPACERY: "spacery",
    Interest.FILM: "film", Interest.TEATR: "teatr", Interest.WYSTAWY: "wystawy", Interest.MUZEA: "muzea",
    Interest.GALERIE: "galerie", Interest.WARSZTATY: "warsztaty", Interest.FESTIWALE: "festiwale",
    Interest.PARKI: "parki", Interest.BASENY: "baseny", Interest.ROZRYWKA: "rozrywka",
    Interest.ZOO: "zoo", Interest.BIBLIOTEKI: "biblioteki", Interest.WIDOKI: "punkty widokowe",
}

# zainteresowanie -> (typy wydarzeń, odbiorcy, kategorie miejsc z OSM, słowa w tytule/tagach)
INTEREST_MATCH: dict[Interest, tuple[set[EventType], set[AudienceTag], set[str], tuple[str, ...]]] = {
    Interest.MUZYKA: ({EventType.KONCERT}, set(), set(), ("koncert", "muzyk", "jazz", "recital")),
    Interest.KULTURA: ({EventType.SPEKTAKL, EventType.WYSTAVA, EventType.FILM, EventType.FESTIWAL}, set(),
                       {"muzeum", "galeria", "biblioteka", "dom_kultury", "teatr", "kino"}, ("teatr", "wystaw", "spektakl")),
    Interest.RODZINA: ({EventType.RODZINNE}, {AudienceTag.DZIECI, AudienceTag.RODZINY},
                       {"zoo", "akwarium", "trampoliny", "park"}, ("rodzin", "dla dzieci", "familij")),
    Interest.SPORT: ({EventType.SPORT}, set(), {"basen", "lodowisko", "obiekt_sportowy", "kregle", "trampoliny"},
                     ("bieg", "mecz", "turniej", "trening")),
    Interest.NATURA: ({EventType.SPACER}, set(), {"park", "punkt_widokowy", "zoo"}, ("przyrod", "eko", "ogród", "las")),
    Interest.SPACERY: ({EventType.SPACER}, set(), {"park", "punkt_widokowy"}, ("spacer",)),
    Interest.EDUKACJA: ({EventType.WARSZTAT, EventType.SPOTKANIE}, set(), {"muzeum", "biblioteka", "dom_kultury"},
                        ("wykład", "warsztat", "edukac", "seminarium")),
    Interest.SPOTKANIA: ({EventType.SPOTKANIE}, set(), {"kawiarnia", "klub_sasiedzki", "dom_kultury"}, ("spotkanie", "dyskusj", "rozmowa")),
    Interest.REKODZIELLO: ({EventType.WARSZTAT}, set(), {"dom_kultury", "klub_sasiedzki"}, ("rękodzie", "szyci", "ceramik", "haft", "warsztat")),
    Interest.JEDZENIE: (set(), set(), {"kawiarnia", "restauracja"}, ("kulinar", "degustac", "jarmark", "food", "kawiarni", "restaurac")),
    Interest.FILM: ({EventType.FILM}, set(), {"kino"}, ("film", "kino", "seans", "projekcj")),
    Interest.TEATR: ({EventType.SPEKTAKL}, set(), {"teatr"}, ("teatr", "spektakl", "opera", "przedstawieni")),
    Interest.WYSTAWY: ({EventType.WYSTAVA}, set(), {"muzeum", "galeria"}, ("wystaw", "wernisaż", "ekspozycj")),
    Interest.MUZEA: ({EventType.WYSTAVA}, set(), {"muzeum"}, ("muzeum", "muzeal")),
    Interest.GALERIE: ({EventType.WYSTAVA}, set(), {"galeria"}, ("galeri", "wernisaż")),
    Interest.WARSZTATY: ({EventType.WARSZTAT}, set(), set(), ("warsztat", "zajęci", "pracowni")),
    Interest.FESTIWALE: ({EventType.FESTIWAL}, set(), set(), ("festiwal", "przegląd")),
    Interest.PARKI: ({EventType.SPACER}, set(), {"park"}, ("park", "ogród")),
    Interest.BASENY: (set(), set(), {"basen"}, ("basen", "pływalni", "aquapark")),
    Interest.ROZRYWKA: (set(), set(), {"escape_room", "kregle", "trampoliny", "lodowisko", "atrakcja"},
                        ("escape", "kręgl", "trampolin", "zabaw", "rozrywk", "stand-up", "kabaret")),
    Interest.ZOO: (set(), set(), {"zoo", "akwarium"}, ("zoo", "akwarium", "zwierząt", "zwierzęt")),
    Interest.BIBLIOTEKI: (set(), set(), {"biblioteka"}, ("bibliotek", "czytelni", "książk", "literat")),
    Interest.WIDOKI: (set(), set(), {"punkt_widokowy"}, ("widok", "taras", "wieża", "panoram")),
}

AGE_AUDIENCE: dict[AgeRange, set[AudienceTag]] = {
    AgeRange.UNDER_18: {AudienceTag.MLODZIEZ, AudienceTag.DZIECI},
    AgeRange.AGE_18_25: {AudienceTag.MLODZIEZ, AudienceTag.STUDENCI},
    AgeRange.AGE_26_40: {AudienceTag.DOROSLI},
    AgeRange.AGE_41_59: {AudienceTag.DOROSLI},
    AgeRange.AGE_60_PLUS: {AudienceTag.SENIORZY},
}
AUDIENCE_LABELS = {AudienceTag.SENIORZY: "dla seniorów", AudienceTag.MLODZIEZ: "dla młodzieży",
                   AudienceTag.STUDENCI: "dla studentów", AudienceTag.DZIECI: "dla dzieci",
                   AudienceTag.RODZINY: "dla rodzin", AudienceTag.DOROSLI: "dla dorosłych"}

NOISY_TYPES = {EventType.KONCERT, EventType.FESTIWAL}
NOISY_WORDS = r"clubbing|disko|dyskotek|impreza|party|rave"
QUIET_KINDS = {"muzeum", "biblioteka", "galeria", "park"}


@dataclass
class ProfileEffects:
    wheelchair: bool = False
    walk_speed: str | None = None
    max_walk_m: int | None = None
    max_transfers: int | None = None
    walk_only: bool = False
    travel_mode: str | None = None  # walk | bike | car | None (= transit / ZTM)
    accessible_places_only: bool = False
    avoid_stairs: bool = False
    max_items: int | None = None
    simple_language: bool = False
    interests: list[Interest] = field(default_factory=list)
    audience: set[AudienceTag] = field(default_factory=set)
    accessibility_checks: list[tuple[str, str]] = field(default_factory=list)  # (typ sprawdzenia, powód)
    quiet: bool = False
    preferred_mode: str | None = None  # tram / bus
    discounts: list[DiscountBenefit] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def applied(self) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key in ("wheelchair", "walk_speed", "max_walk_m", "max_transfers", "walk_only", "travel_mode",
                    "accessible_places_only", "avoid_stairs", "max_items", "simple_language", "quiet", "preferred_mode"):
            value = getattr(self, key)
            if value not in (None, False):
                result[key] = value
        if self.interests:
            result["interests"] = [INTEREST_LABELS.get(i, i.value) for i in self.interests]
        if self.audience:
            result["audience"] = sorted(a.value for a in self.audience)
        if self.accessibility_checks:
            result["accessibility"] = [reason for _, reason in self.accessibility_checks]
        return result


def _tighten(current: int | None, value: int) -> int:
    return value if current is None else min(current, value)


def effects_from_profile(profile: ProfilePreferences | None) -> ProfileEffects:
    effects = ProfileEffects()
    if profile is None or profile.profile_skipped:
        return effects

    needs = set(profile.accessibility_needs)
    if AccessibilityNeed.WOZEK in needs:
        effects.wheelchair = True
        effects.accessible_places_only = True
        effects.avoid_stairs = True
        effects.walk_speed = "slow"
        effects.max_walk_m = _tighten(effects.max_walk_m, 400)
        effects.max_transfers = _tighten(effects.max_transfers, 1)
        effects.accessibility_checks.append(("mobility", "dostępność dla wózków"))
    if needs & {AccessibilityNeed.MOBILNOSC, AccessibilityNeed.BEZ_SCHODOW}:
        effects.walk_speed = "slow"
        effects.max_walk_m = _tighten(effects.max_walk_m, 500)
        effects.max_transfers = _tighten(effects.max_transfers, 1)
        if AccessibilityNeed.BEZ_SCHODOW in needs:
            effects.avoid_stairs = True
        if not any(kind == "mobility" for kind, _ in effects.accessibility_checks):
            effects.accessibility_checks.append(("mobility", "bez barier"))
    if AccessibilityNeed.SLUCH in needs:
        effects.accessibility_checks.append(("hearing", "pętla indukcyjna / PJM"))
    if AccessibilityNeed.WZROK in needs:
        effects.accessibility_checks.append(("sight", "udogodnienia dla niewidomych"))
        effects.simple_language = True
    if AccessibilityNeed.LATWY_JEZYK in needs:
        effects.simple_language = True
        effects.max_items = _tighten(effects.max_items, 2)
    if AccessibilityNeed.CISZA in needs:
        effects.quiet = True

    if profile.age_range:
        effects.audience |= AGE_AUDIENCE.get(profile.age_range, set())
        if profile.age_range == AgeRange.AGE_60_PLUS:
            effects.max_items = _tighten(effects.max_items, 2)
    effects.interests = list(profile.interests)
    if Interest.RODZINA in profile.interests:
        effects.audience |= {AudienceTag.DZIECI, AudienceTag.RODZINY}

    transport = profile.preferred_transport
    if transport == TransportPreference.PIESZO:
        effects.walk_only = True
        effects.travel_mode = "walk"
    elif transport == TransportPreference.ROWER:
        effects.travel_mode = "bike"
        effects.notes.append("Profil: dojazd rowerem — trasy liczone rowerem (bez ZTM)")
    elif transport == TransportPreference.SAMOCHOD:
        effects.travel_mode = "car"
        effects.notes.append("Profil: dojazd samochodem — trasy liczone autem (bez ZTM)")
    elif transport == TransportPreference.TRAMWAJ:
        effects.preferred_mode = "tram"
    elif transport == TransportPreference.AUTOBUS:
        effects.preferred_mode = "bus"

    effects.discounts = list(profile.discounts)
    return effects


def _event_text(event: Event) -> str:
    return " ".join(filter(None, [event.title, event.category, " ".join(event.specification.tags)])).lower()


def _matches_accessibility_check(kind: str, summary: dict[str, Any]) -> bool:
    """Pozytywne dopasowanie tylko gdy źródło potwierdza udogodnienie (nigdy przy przeczeniach)."""
    statuses = status_map(summary)
    if kind == "mobility":
        if has_mobility_barrier(summary):
            return False
        return (
            statuses.get("stairs") == "available"
            or statuses.get("wheelchair") == "available"
            or statuses.get("elevator") == "available"
        )
    if kind == "hearing":
        return (
            statuses.get("hearing_loop") == "available"
            or statuses.get("sign_language") == "available"
            or statuses.get("captions") == "available"
        )
    if kind == "sight":
        return statuses.get("audio_description") == "available"
    return False


def score_and_reasons(
    event: Event,
    attraction_kind: str | None,
    effects: ProfileEffects,
    accessibility: dict[str, Any] | None = None,
) -> tuple[float, list[str]]:
    """(premia do wyniku: ujemna = lepiej, powody po polsku). Tylko dane ze źródła."""
    bonus = 0.0
    reasons: list[str] = []
    text = _event_text(event)

    matched = []
    for interest in effects.interests:
        rule = INTEREST_MATCH.get(interest)
        if not rule:
            continue
        types, audience, kinds, words = rule
        if (
            event.specification.event_type in types
            or (audience and set(event.audience) & audience)
            or (attraction_kind and attraction_kind in kinds)
            or any(word in text for word in words)
        ):
            matched.append(INTEREST_LABELS.get(interest, interest.value))
    if matched:
        bonus -= 15 * len(matched)
        reasons.append("pasuje do zainteresowań: " + ", ".join(matched))

    audience_hit = set(event.audience) & effects.audience
    if audience_hit:
        bonus -= 10
        reasons.append(", ".join(sorted(AUDIENCE_LABELS.get(a, a.value) for a in audience_hit)) + "")

    summary = accessibility or analyze_notes(event.accessibility_notes, event.source_name)
    for kind, reason in effects.accessibility_checks:
        if _matches_accessibility_check(kind, summary):
            bonus -= 12
            reasons.append(reason)
    if (effects.wheelchair or effects.avoid_stairs) and has_mobility_barrier(summary):
        bonus += 45

    if effects.quiet:
        if attraction_kind in QUIET_KINDS:
            bonus -= 10
            reasons.append("spokojne miejsce")
        elif event.specification.event_type in NOISY_TYPES or re.search(NOISY_WORDS, text):
            bonus += 30
    return bonus, reasons


def route_mode_bonus(route: dict[str, Any] | None, effects: ProfileEffects) -> float:
    if not route or not effects.preferred_mode:
        return 0.0
    modes = [m for m in route.get("modes", []) if m]
    if not modes:
        return 0.0
    return -5.0 if all(m == effects.preferred_mode for m in modes) else 5.0 * sum(m != effects.preferred_mode for m in modes)


DISCOUNT_LABELS = {
    DiscountBenefit.KARTA_DUZEJ_RODZINY: "Karta Dużej Rodziny", DiscountBenefit.SENIOR: "ulga seniora",
    DiscountBenefit.MIESZKANCA: "Karta Mieszkańca", DiscountBenefit.STUDENT: "legitymacja studencka",
    DiscountBenefit.UCZEN: "legitymacja szkolna", DiscountBenefit.NIEPELNOSPRAWNOSC: "ulga dla osób z niepełnosprawnością",
    DiscountBenefit.BEZROBOTNY: "ulga dla osób bezrobotnych",
}


def discount_note(effects: ProfileEffects) -> str | None:
    if not effects.discounts:
        return None
    names = ", ".join(DISCOUNT_LABELS.get(d, d.value) for d in effects.discounts)
    return f"Masz w profilu: {names} — możliwa zniżka, sprawdź u organizatora (ceny w planie są ze źródła)"
