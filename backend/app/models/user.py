from datetime import datetime
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


class AgeRange(StrEnum):
    UNDER_18 = "under_18"
    AGE_18_25 = "18_25"
    AGE_26_40 = "26_40"
    AGE_41_59 = "41_59"
    AGE_60_PLUS = "60_plus"


class Interest(StrEnum):
    MUZYKA = "muzyka"
    SPORT = "sport"
    KULTURA = "kultura"
    RODZINA = "rodzina"
    REKODZIELLO = "rekodzielo"
    NATURA = "natura"
    JEDZENIE = "jedzenie"
    EDUKACJA = "edukacja"
    SPOTKANIA = "spotkania"
    SPACERY = "spacery"
    FILM = "film"
    TEATR = "teatr"
    WYSTAWY = "wystawy"
    MUZEA = "muzea"
    GALERIE = "galerie"
    WARSZTATY = "warsztaty"
    FESTIWALE = "festiwale"
    PARKI = "parki"
    BASENY = "baseny"
    ROZRYWKA = "rozrywka"
    ZOO = "zoo"
    BIBLIOTEKI = "biblioteki"
    WIDOKI = "widoki"


class DiscountBenefit(StrEnum):
    KARTA_DUZEJ_RODZINY = "karta_duzej_rodziny"
    SENIOR = "senior"
    MIESZKANCA = "mieszkanca"
    STUDENT = "student"
    UCZEN = "uczen"
    NIEPELNOSPRAWNOSC = "niepelnosprawnosc"
    BEZROBOTNY = "bezrobotny"


class TransportPreference(StrEnum):
    PIESZO = "pieszo"
    ROWER = "rower"
    TRAMWAJ = "tramwaj"
    AUTOBUS = "autobus"
    SAMOCHOD = "samochod"
    DOWOLNY = "dowolny"


class AccessibilityNeed(StrEnum):
    MOBILNOSC = "mobilnosc"
    WZROK = "wzrok"
    SLUCH = "sluch"
    WOZEK = "wózek"
    BEZ_SCHODOW = "bez_schodow"
    LATWY_JEZYK = "latwy_jezyk"
    CISZA = "cisza"


InterestsList = Annotated[list[Interest], Field(default_factory=list, max_length=25)]
DiscountsList = Annotated[list[DiscountBenefit], Field(default_factory=list)]
AccessibilityList = Annotated[list[AccessibilityNeed], Field(default_factory=list)]


def _validate_interests_count(interests: list[Interest]) -> list[Interest]:
    if interests and not (3 <= len(interests) <= 25):
        raise ValueError("Wybierz co najmniej 3 zainteresowania (albo zostaw puste przy pominięciu profilu).")
    if len(set(interests)) != len(interests):
        raise ValueError("Zainteresowania nie mogą się powtarzać.")
    return interests


class ProfilePreferences(BaseModel):
    """Preferencje zbierane przy wejściu / po rejestracji — da się pominąć."""

    age_range: AgeRange | None = None
    interests: InterestsList = Field(default_factory=list)
    discounts: DiscountsList = Field(default_factory=list)
    preferred_transport: TransportPreference | None = None
    accessibility_needs: AccessibilityList = Field(default_factory=list)
    profile_skipped: bool = False
    profile_completed: bool = False

    @field_validator("interests")
    @classmethod
    def interests_count(cls, value: list[Interest]) -> list[Interest]:
        return _validate_interests_count(value)

    @model_validator(mode="after")
    def sync_completion_flags(self) -> "ProfilePreferences":
        if self.profile_skipped:
            self.profile_completed = False
            return self

        has_core = self.age_range is not None and len(self.interests) >= 3
        self.profile_completed = has_core
        return self


class UserAccountCreate(BaseModel):
    """Dane potrzebne do założenia konta (zapis w Supabase)."""

    nick: Annotated[str, Field(min_length=2, max_length=40)]
    email: EmailStr
    password: Annotated[str, Field(min_length=8, max_length=128)]
    first_name: Annotated[str | None, Field(default=None, max_length=80)]
    last_name: Annotated[str | None, Field(default=None, max_length=80)]
    phone: Annotated[str | None, Field(default=None, max_length=32)]
    residence: Annotated[str | None, Field(default=None, max_length=120)]
    preferences: ProfilePreferences = Field(default_factory=ProfilePreferences)


class UserProfileUpdate(BaseModel):
    """Aktualizacja profilu (konto lub mergowanie z cookie)."""

    nick: Annotated[str | None, Field(default=None, min_length=2, max_length=40)]
    first_name: Annotated[str | None, Field(default=None, max_length=80)]
    last_name: Annotated[str | None, Field(default=None, max_length=80)]
    phone: Annotated[str | None, Field(default=None, max_length=32)]
    residence: Annotated[str | None, Field(default=None, max_length=120)]
    preferences: ProfilePreferences | None = None


class UserProfile(BaseModel):
    """Pełny profil konta w bazie."""

    id: UUID
    nick: str
    email: EmailStr
    first_name: str | None = None
    last_name: str | None = None
    phone: str | None = None
    residence: str | None = None
    preferences: ProfilePreferences
    created_at: datetime | None = None
    updated_at: datetime | None = None


class GuestProfileCookie(BaseModel):
    """
    Profil gościa bez konta — trzymany w cookie.
    Bez nicka/maila; po rejestracji można scalić z kontem.
    """

    version: int = 1
    preferences: ProfilePreferences = Field(default_factory=ProfilePreferences)
    first_name: str | None = None
    residence: str | None = None

    @classmethod
    def cookie_name(cls) -> str:
        return "gdansk_guest_profile"
