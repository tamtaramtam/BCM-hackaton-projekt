import pytest
from pydantic import ValidationError

from app.models.user import Interest, ProfilePreferences, SearchArea


def test_preferences_require_three_interests_without_an_upper_limit():
    with pytest.raises(ValidationError):
        ProfilePreferences(interests=[Interest.MUZYKA, Interest.SPORT])

    preferences = ProfilePreferences(
        interests=[
            Interest.MUZYKA,
            Interest.SPORT,
            Interest.KULTURA,
            Interest.LITERATURA,
            Interest.KINO,
            Interest.TANIEC,
        ]
    )

    assert len(preferences.interests) == 6
    assert preferences.profile_completed


def test_search_area_requires_both_coordinates_or_neither():
    with pytest.raises(ValidationError):
        SearchArea(district="Śródmieście", latitude=54.35)

    area = SearchArea(district="Śródmieście", radius_km=25)

    assert area.longitude is None

