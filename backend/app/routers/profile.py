from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.geocoder import (
    GDANSK_DISTRICTS,
    GeocoderError,
    GeocoderNotFoundError,
    geocode_gdansk_location,
)
from app.models.labels import (
    ACCESSIBILITY_LABELS,
    AGE_RANGE_LABELS,
    DISCOUNT_LABELS,
    INTEREST_LABELS,
    TRANSPORT_LABELS,
)
from app.models.user import GuestProfileCookie

router = APIRouter(prefix="/api/profile", tags=["profile"])


class GeocodeRequest(BaseModel):
    district: str = Field(min_length=1, max_length=100)
    street: str | None = Field(default=None, max_length=120)


@router.get("/schema")
def profile_schema() -> dict[str, object]:
    """Opcje onboardingowe + info o cookie vs konto."""
    return {
        "storage": {
            "guest_cookie": GuestProfileCookie.cookie_name(),
            "guest": "Bez konta preferencje są w cookie przeglądarki.",
            "account": "Po rejestracji profil trafia do tabeli profiles w Supabase.",
        },
        "age_ranges": [
            {"value": key.value, "label": label} for key, label in AGE_RANGE_LABELS.items()
        ],
        "interests": [
            {"value": key.value, "label": label} for key, label in INTEREST_LABELS.items()
        ],
        "interests_rules": {"min": 3, "max": None, "optional_if_skipped": True},
        "districts": list(GDANSK_DISTRICTS),
        "discounts": [
            {"value": key.value, "label": label} for key, label in DISCOUNT_LABELS.items()
        ],
        "transport": [
            {"value": key.value, "label": label} for key, label in TRANSPORT_LABELS.items()
        ],
        "accessibility_needs": [
            {"value": key.value, "label": label}
            for key, label in ACCESSIBILITY_LABELS.items()
        ],
        "account_fields": {
            "required": ["nick", "email", "password"],
            "optional": ["first_name", "last_name", "phone", "residence"],
        },
    }


@router.post("/geocode")
async def geocode_location(payload: GeocodeRequest) -> dict[str, float]:
    if payload.district not in GDANSK_DISTRICTS:
        raise HTTPException(status_code=422, detail="Wybierz dzielnicę Gdańska z listy.")

    try:
        return await geocode_gdansk_location(payload.district, payload.street)
    except GeocoderNotFoundError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except GeocoderError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
