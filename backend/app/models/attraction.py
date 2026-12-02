"""Miejsce „stałe” — aktywność bez konkretnej daty (muzeum, park, basen…), dane z OpenStreetMap."""

from __future__ import annotations

from pydantic import BaseModel, Field

ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"


class Attraction(BaseModel):
    id: str = Field(description="Stabilne UUID (z adresu obiektu OSM) — do planu / wykluczeń")
    osm_id: str = Field(description="np. node/123")
    name: str
    kind: str = Field(description="muzeum, galeria, park, basen…")
    kind_label: str
    latitude: float
    longitude: float
    address: str | None = None
    opening_hours_raw: str | None = Field(default=None, description="Dosłownie z OSM")
    hours_known: bool = False
    wheelchair: str | None = Field(default=None, description="yes / limited / no z OSM")
    accessibility_notes: str | None = None
    osm_accessibility_tags: dict[str, str] = Field(
        default_factory=dict,
        description="Jawne tagi dostępności z OSM (toilets:wheelchair, step_count, ramp, elevator, hearing_loop…)",
    )
    is_free: bool | None = Field(default=None, description="fee=no -> True, fee=yes -> False, brak -> None")
    reservation: str | None = Field(default=None, description="yes / recommended / required / no z OSM")
    website: str | None = None
    phone: str | None = None
    indoor: bool | None = None
    indoor_basis: str = "brak danych"
    visit_minutes: int = Field(description="Szacowany czas wizyty — założenie planu, nie dana źródła")
    source_name: str = "OpenStreetMap"
    source_url: str
    attribution: str = ATTRIBUTION
