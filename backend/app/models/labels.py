"""Polskie etykiety do UI / onboarding."""

from app.models.user import (
    AccessibilityNeed,
    AgeRange,
    DiscountBenefit,
    Interest,
    TransportPreference,
)

AGE_RANGE_LABELS: dict[AgeRange, str] = {
    AgeRange.UNDER_18: "poniżej 18 lat",
    AgeRange.AGE_18_25: "18–25 lat",
    AgeRange.AGE_26_40: "26–40 lat",
    AgeRange.AGE_41_59: "41–59 lat",
    AgeRange.AGE_60_PLUS: "60+ lat",
}

INTEREST_LABELS: dict[Interest, str] = {
    Interest.MUZYKA: "Muzyka / koncerty",
    Interest.SPORT: "Sport",
    Interest.KULTURA: "Kultura",
    Interest.RODZINA: "Rodzina",
    Interest.REKODZIELLO: "Rękodzieło",
    Interest.NATURA: "Natura",
    Interest.JEDZENIE: "Jedzenie",
    Interest.EDUKACJA: "Edukacja",
    Interest.SPOTKANIA: "Spotkania",
    Interest.SPACERY: "Spacery",
    Interest.FILM: "Film",
    Interest.TEATR: "Teatr / spektakle",
    Interest.WYSTAWY: "Wystawy",
    Interest.MUZEA: "Muzea",
    Interest.GALERIE: "Galerie",
    Interest.WARSZTATY: "Warsztaty",
    Interest.FESTIWALE: "Festiwale",
    Interest.PARKI: "Parki",
    Interest.BASENY: "Baseny",
    Interest.ROZRYWKA: "Rozrywka",
    Interest.ZOO: "Zoo",
    Interest.BIBLIOTEKI: "Biblioteki",
    Interest.WIDOKI: "Punkty widokowe",
}

DISCOUNT_LABELS: dict[DiscountBenefit, str] = {
    DiscountBenefit.KARTA_DUZEJ_RODZINY: "Karta Dużej Rodziny",
    DiscountBenefit.SENIOR: "Ulga seniora",
    DiscountBenefit.MIESZKANCA: "Karta mieszkańca",
    DiscountBenefit.STUDENT: "Status studenta",
    DiscountBenefit.UCZEN: "Status ucznia",
    DiscountBenefit.NIEPELNOSPRAWNOSC: "Orzeczenie o niepełnosprawności",
    DiscountBenefit.BEZROBOTNY: "Status osoby bezrobotnej",
}

TRANSPORT_LABELS: dict[TransportPreference, str] = {
    TransportPreference.PIESZO: "Pieszo",
    TransportPreference.ROWER: "Rower",
    TransportPreference.TRAMWAJ: "Tramwaj",
    TransportPreference.AUTOBUS: "Autobus",
    TransportPreference.SAMOCHOD: "Samochód",
    TransportPreference.DOWOLNY: "Bez preferencji",
}

ACCESSIBILITY_LABELS: dict[AccessibilityNeed, str] = {
    AccessibilityNeed.MOBILNOSC: "Ograniczona mobilność",
    AccessibilityNeed.WZROK: "Problemy ze wzrokiem",
    AccessibilityNeed.SLUCH: "Problemy ze słuchem",
    AccessibilityNeed.WOZEK: "Poruszam się na wózku",
    AccessibilityNeed.BEZ_SCHODOW: "Unikam schodów",
    AccessibilityNeed.LATWY_JEZYK: "Prosty, jasny język",
    AccessibilityNeed.CISZA: "Preferuję ciche miejsca",
}
