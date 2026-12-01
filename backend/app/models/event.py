from datetime import date, datetime, time
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, HttpUrl, field_validator, model_validator


class EventType(StrEnum):
    KONCERT = "koncert"
    SPEKTAKL = "spektakl"
    WYSTAVA = "wystawa"
    WARSZTAT = "warsztat"
    SPOTKANIE = "spotkanie"
    SPORT = "sport"
    RODZINNE = "rodzinne"
    FILM = "film"
    FESTIWAL = "festiwal"
    SPACER = "spacer"
    INNE = "inne"


class EventGenre(StrEnum):
    # Muzyka
    ROCK = "rock"
    POP = "pop"
    JAZZ = "jazz"
    KLASYCZNA = "klasyczna"
    HIPHOP = "hiphop"
    ELEKTRONICZNA = "elektroniczna"
    FOLK = "folk"
    # Literatura / teatr / film
    DRAMAT = "dramat"
    ROMANS = "romans"
    KRYMINAL = "kryminal"
    KOMEDIA = "komedia"
    THRILLER = "thriller"
    FANTASY = "fantasy"
    REPORTAZ = "reportaz"
    POEZJA = "poezja"
    # Inne
    EDUKACJA = "edukacja"
    HISTORIA = "historia"
    SZTUKA = "sztuka"
    DLA_DZIECI = "dla_dzieci"
    INNE = "inne"


class AudienceTag(StrEnum):
    WSZYSCY = "wszyscy"
    DZIECI = "dzieci"
    RODZINY = "rodziny"
    MLODZIEZ = "mlodziez"
    DOROSLI = "dorosli"
    SENIORZY = "seniorzy"
    STUDENCI = "studenci"
    TURYSICI = "turysci"


class OpeningHoursEntry(BaseModel):
    """Godziny otwarcia w danym dniu (None = brak danych w źródle)."""

    weekday: Annotated[int | None, Field(default=None, ge=0, le=6)] = None  # 0=pon
    on_date: date | None = None
    opens_at: time | None = None
    closes_at: time | None = None
    note: str | None = None
    is_closed: bool = False


class EventLocation(BaseModel):
    name: str | None = None
    address: str | None = None
    district: str | None = None
    city: str = "Gdańsk"
    latitude: float | None = None
    longitude: float | None = None
    raw: str | None = Field(
        default=None,
        description="Oryginalny tekst lokalizacji ze źródła, gdy nie da się rozbić.",
    )


class EventPrice(BaseModel):
    """Cena — jeśli źródło nie podaje, amount/is_free zostają None + missing=True."""

    amount_min: float | None = None
    amount_max: float | None = None
    currency: str = "PLN"
    is_free: bool | None = None
    missing: bool = False
    note: str | None = None

    @model_validator(mode="after")
    def normalize_missing(self) -> "EventPrice":
        if self.amount_min is None and self.amount_max is None and self.is_free is None:
            self.missing = True
        if self.is_free is True:
            self.amount_min = 0
            self.amount_max = 0
            self.missing = False
        return self


class ExternalRating(BaseModel):
    """Ocena z zewnętrznego serwisu (np. Google, Facebook, portal)."""

    source_name: str
    score: float | None = None
    scale_max: float = 5.0
    ratings_count: int | None = None
    url: HttpUrl | None = None
    missing: bool = False

    @model_validator(mode="after")
    def normalize_missing(self) -> "ExternalRating":
        if self.score is None:
            self.missing = True
        return self


class AppRatingSummary(BaseModel):
    """Zagregowane oceny z naszej aplikacji."""

    average: float | None = None
    ratings_count: int = 0
    scale_max: float = 5.0


class TravelInfo(BaseModel):
    """Dojazd, parking, opcje powrotu — brak w źródle = None / missing."""

    how_to_get: str | None = None
    parking: str | None = None
    return_options: str | None = None
    public_transport_hint: str | None = None
    missing: bool = False

    @model_validator(mode="after")
    def normalize_missing(self) -> "TravelInfo":
        if not any([self.how_to_get, self.parking, self.return_options, self.public_transport_hint]):
            self.missing = True
        return self


class EventContact(BaseModel):
    phone: str | None = None
    email: EmailStr | None = None
    missing: bool = False

    @model_validator(mode="after")
    def normalize_missing(self) -> "EventContact":
        if self.phone is None and self.email is None:
            self.missing = True
        return self


class EventSpecification(BaseModel):
    """Typ wydarzenia + gatunki/tematy (np. koncert → rock, pop)."""

    event_type: EventType = EventType.INNE
    genres: list[EventGenre] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list, description="Dodatkowe tagi ze źródła")


class EventBase(BaseModel):
    title: Annotated[str, Field(min_length=1, max_length=300)]
    description: str | None = None

    # Czas
    start_date: date | None = None
    end_date: date | None = None
    duration_days: Annotated[int | None, Field(default=None, ge=1)] = None
    start_time: time | None = None
    end_time: time | None = None
    opening_hours: list[OpeningHoursEntry] = Field(default_factory=list)
    schedule_missing: bool = False

    location: EventLocation = Field(default_factory=EventLocation)
    price: EventPrice = Field(default_factory=EventPrice)
    specification: EventSpecification = Field(default_factory=EventSpecification)

    audience: list[AudienceTag] = Field(default_factory=list)
    attractions: list[str] = Field(default_factory=list)
    organizer: str | None = None

    travel: TravelInfo = Field(default_factory=TravelInfo)
    contact: EventContact = Field(default_factory=EventContact)

    external_ratings: list[ExternalRating] = Field(default_factory=list)
    app_rating: AppRatingSummary = Field(default_factory=AppRatingSummary)

    # Wymagane przez regulamin hackatonu
    source_name: Annotated[str, Field(min_length=1, max_length=120)]
    source_url: HttpUrl
    category: str | None = None

    ticket_url: HttpUrl | None = Field(
        default=None,
        description="Link do biletów ze źródła (np. schema.org offers.url)",
    )
    registration_url: HttpUrl | None = Field(
        default=None,
        description="Link do zapisów / rejestracji ze źródła",
    )
    image_url: HttpUrl | None = Field(
        default=None,
        description="URL zdjęcia / grafiki wydarzenia ze źródła",
    )
    all_day: bool = False
    is_online: bool | None = Field(
        default=None,
        description="True/False gdy źródło jawnie podaje tryb; None = brak danych",
    )

    indoor: bool | None = None
    accessibility_notes: str | None = None

    @model_validator(mode="after")
    def derive_duration_and_schedule_flags(self) -> "EventBase":
        if self.start_date and self.end_date and self.duration_days is None:
            self.duration_days = (self.end_date - self.start_date).days + 1
        elif self.start_date and self.duration_days and self.end_date is None:
            from datetime import timedelta

            self.end_date = self.start_date + timedelta(days=self.duration_days - 1)

        if self.start_date is None and not self.opening_hours:
            self.schedule_missing = True
        return self

    @field_validator("attractions")
    @classmethod
    def strip_empty_attractions(cls, value: list[str]) -> list[str]:
        return [item.strip() for item in value if item and item.strip()]


class EventCreate(EventBase):
    """Nowy event z ingestu / API."""

    external_id: str | None = Field(
        default=None,
        description="ID w systemie źródłowym, do deduplikacji",
    )


class Event(EventBase):
    """Event zapisany w bazie."""

    id: UUID
    external_id: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class EventRatingCreate(BaseModel):
    """Ocena użytkownika w naszej aplikacji."""

    event_id: UUID
    score: Annotated[float, Field(ge=1, le=5)]
    comment: Annotated[str | None, Field(default=None, max_length=1000)] = None


class EventRating(EventRatingCreate):
    id: UUID
    user_id: UUID | None = None
    created_at: datetime | None = None
