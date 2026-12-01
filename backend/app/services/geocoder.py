"""Geocode a Gdansk district and optional street through the shared OSM service."""

from __future__ import annotations

import re

from app.scrapers.common import clean_text
from app.services.geocoding import Geocoder, GeocodingRequestError, nominatim_client

GDANSK_DISTRICTS = (
    "Aniołki",
    "Brętowo",
    "Brzeźno",
    "Chełm",
    "Jasień",
    "Kokoszki",
    "Krakowiec-Górki Zachodnie",
    "Letnica",
    "Matarnia",
    "Młyniska",
    "Nowy Port",
    "Oliwa",
    "Olszynka",
    "Orunia-Św. Wojciecha-Lipce",
    "Orunia Górna-Gdańsk Południe",
    "Osowa",
    "Piecki-Migowo",
    "Przeróbka",
    "Przymorze Małe",
    "Przymorze Wielkie",
    "Rudniki",
    "Siedlce",
    "Stogi",
    "Strzyża",
    "Suchanino",
    "Śródmieście",
    "Ujeścisko-Łostowice",
    "VII Dwór",
    "Wrzeszcz Dolny",
    "Wrzeszcz Górny",
    "Wyspa Sobieszewska",
    "Wzgórze Mickiewicza",
    "Zaspa-Młyniec",
    "Zaspa-Rozstaje",
    "Żabianka-Wejhera-Jelitkowo-Tysiąclecia",
)

_geocoder = Geocoder()


class GeocoderError(RuntimeError):
    """The geocoding service could not provide a usable result."""


class GeocoderNotFoundError(GeocoderError):
    """No matching Gdansk location was found."""


async def geocode_gdansk_location(district: str, street: str | None) -> dict[str, float]:
    clean_street = clean_text(street or "")
    clean_street = re.sub(
        r"\s+\d+[A-Za-z]?(?:\s*[/\-]\s*\d+[A-Za-z]?)?$",
        "",
        clean_street,
    )
    query = ", ".join(part for part in (clean_street, district, "Gdańsk") if part)

    try:
        async with nominatim_client() as client:
            results = await _geocoder.search(
                client,
                query,
                limit=1,
                raise_errors=True,
            )
        _geocoder.save()
    except GeocodingRequestError as error:
        raise GeocoderError(str(error)) from error

    if not results:
        raise GeocoderNotFoundError("Nie znaleziono lokalizacji. Sprawdź nazwę ulicy.")

    return {
        "latitude": results[0]["lat"],
        "longitude": results[0]["lon"],
    }
