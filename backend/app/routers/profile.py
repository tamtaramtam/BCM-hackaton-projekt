from fastapi import APIRouter

from app.models.labels import (
    ACCESSIBILITY_LABELS,
    AGE_RANGE_LABELS,
    DISCOUNT_LABELS,
    INTEREST_LABELS,
    TRANSPORT_LABELS,
)
from app.models.user import GuestProfileCookie

router = APIRouter(prefix="/api/profile", tags=["profile"])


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
        "interests_rules": {"min": 3, "max": 25, "optional_if_skipped": True},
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
