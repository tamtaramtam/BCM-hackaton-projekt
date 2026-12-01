from fastapi import APIRouter

from app.models.event_labels import AUDIENCE_LABELS, EVENT_GENRE_LABELS, EVENT_TYPE_LABELS

router = APIRouter(prefix="/api/events", tags=["events"])


@router.get("/schema")
def events_schema() -> dict[str, object]:
    return {
        "fields": [
            "title",
            "description",
            "start_date",
            "end_date",
            "duration_days",
            "opening_hours",
            "location",
            "price",
            "specification",
            "audience",
            "attractions",
            "organizer",
            "travel",
            "contact",
            "external_ratings",
            "app_rating",
            "source_name",
            "source_url",
        ],
        "rules": {
            "no_invented_data": True,
            "missing_from_source": "Ustaw null / missing=true — nie domyślaj ceny, godzin ani udogodnień.",
            "source_url_required": True,
        },
        "event_types": [
            {"value": key.value, "label": label} for key, label in EVENT_TYPE_LABELS.items()
        ],
        "genres": [
            {"value": key.value, "label": label} for key, label in EVENT_GENRE_LABELS.items()
        ],
        "audience": [
            {"value": key.value, "label": label} for key, label in AUDIENCE_LABELS.items()
        ],
    }
