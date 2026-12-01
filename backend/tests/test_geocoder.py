import asyncio

import pytest
from fastapi import HTTPException

from app.routers import profile
from app.services import geocoder, geocoding


class FakeResponse:
    def json(self):
        return [
            {
                "lat": "54.35",
                "lon": "18.65",
                "name": "Testowa",
                "display_name": "Testowa, Aniołki, Gdańsk",
            }
        ]


class FakeClient:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return None

    async def get(self, url, *, params):
        self.params = params
        return FakeResponse()


def test_geocoder_strips_building_number_and_uses_shared_cache(monkeypatch, tmp_path):
    client = FakeClient()
    monkeypatch.setattr(geocoder, "_geocoder", geocoding.Geocoder(tmp_path / "cache.json"))
    monkeypatch.setattr(geocoder, "nominatim_client", lambda: client)
    monkeypatch.setattr(geocoding, "MIN_REQUEST_INTERVAL", 0)

    async def look_up_twice():
        result = await geocoder.geocode_gdansk_location("Aniołki", "Testowa 123/4")
        cached_result = await geocoder.geocode_gdansk_location("Aniołki", "Testowa")
        return result, cached_result

    result, cached_result = asyncio.run(look_up_twice())

    assert result == {"latitude": 54.35, "longitude": 18.65}
    assert cached_result == result
    assert client.params["q"] == "Testowa, Aniołki, Gdańsk"
    assert client.params["viewbox"] == "18.42,54.45,18.96,54.27"


def test_geocode_route_accepts_a_gdansk_district(monkeypatch):
    async def fake_geocode(district, street):
        return {"latitude": 54.35, "longitude": 18.65}

    monkeypatch.setattr(profile, "geocode_gdansk_location", fake_geocode)

    result = asyncio.run(
        profile.geocode_location(profile.GeocodeRequest(district="Aniołki", street="Testowa"))
    )

    assert result == {"latitude": 54.35, "longitude": 18.65}


def test_geocode_route_rejects_other_cities():
    with pytest.raises(HTTPException) as error:
        asyncio.run(profile.geocode_location(profile.GeocodeRequest(district="Gdynia")))

    assert error.value.status_code == 422
