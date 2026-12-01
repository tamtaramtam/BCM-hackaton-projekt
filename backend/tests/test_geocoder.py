import pytest
from fastapi import HTTPException

from app.routers import profile
from app.services import geocoder


class FakeResponse:
    def raise_for_status(self):
        return None

    def json(self):
        return [{"lat": "54.35", "lon": "18.65"}]


def test_geocoder_strips_building_number_and_caches_results(monkeypatch):
    requests = []

    def fake_get(url, *, params, headers, timeout):
        requests.append((url, params, headers, timeout))
        return FakeResponse()

    monkeypatch.setattr(geocoder.httpx, "get", fake_get)
    monkeypatch.setattr(geocoder, "_MIN_REQUEST_INTERVAL", 0)

    result = geocoder.geocode_gdansk_location("Aniołki", "Testowa 123/4")
    cached_result = geocoder.geocode_gdansk_location("Aniołki", "Testowa")

    assert result == {"latitude": 54.35, "longitude": 18.65}
    assert cached_result == result
    assert len(requests) == 1
    assert requests[0][1]["q"] == "Testowa, Aniołki, Gdańsk, Polska"
    assert "GdanskNaDzis" in requests[0][2]["User-Agent"]


def test_geocode_route_accepts_a_gdansk_district(monkeypatch):
    monkeypatch.setattr(
        profile,
        "geocode_gdansk_location",
        lambda district, street: {"latitude": 54.35, "longitude": 18.65},
    )

    result = profile.geocode_location(
        profile.GeocodeRequest(district="Aniołki", street="Testowa")
    )

    assert result == {"latitude": 54.35, "longitude": 18.65}


def test_geocode_route_rejects_other_cities():
    with pytest.raises(HTTPException) as error:
        profile.geocode_location(profile.GeocodeRequest(district="Gdynia"))

    assert error.value.status_code == 422
