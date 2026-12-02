"""Routing OpenRouteService (pieszo / rower / auto) z cichym fallbackiem do linii prostej.

Nigdy nie rzuca wyjątku na zewnątrz — przy braku klucza, 429/403, timeoutcie
albo błędzie sieci zwraca odcinek prosty (haversine × detour).
"""

from __future__ import annotations

import logging
import math
import time
from typing import Any, Literal

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

TravelMode = Literal["walk", "bike", "car"]

ORS_BASE = "https://api.heigit.org/openrouteservice/v2/directions"
ORS_PROFILE: dict[TravelMode, str] = {
    "walk": "foot-walking",
    "bike": "cycling-regular",
    "car": "driving-car",
}
# Prędkości awaryjne (km/h), gdy ORS nie poda czasu
FALLBACK_KMH: dict[TravelMode, float] = {
    "walk": 4.5,
    "bike": 15.0,
    "car": 30.0,
}
DETOUR = 1.3
_QUOTA_BACKOFF_S = 5 * 60
_quota_blocked_until = 0.0


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def _mps(mode: TravelMode, override_mps: float | None = None) -> float:
    if override_mps is not None and override_mps > 0:
        return override_mps
    return FALLBACK_KMH[mode] * 1000 / 3600


def _straight(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
    mode: TravelMode,
    reason: str,
    *,
    speed_mps: float | None = None,
) -> dict[str, Any]:
    meters = max(0, round(_haversine_m(lat1, lon1, lat2, lon2) * DETOUR))
    mps = _mps(mode, speed_mps)
    minutes = math.ceil(meters / mps / 60) if meters and mps > 0 else 0
    return {
        "meters": meters,
        "minutes": minutes,
        "path": [[lat1, lon1], [lat2, lon2]],
        "geometry_source": "straight",
        "fallback_reason": reason,
        "mode": mode,
    }


def resolve_route(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
    *,
    mode: TravelMode = "walk",
    walk_mps: float | None = None,
) -> dict[str, Any]:
    """Trasa ORS po drogach albo linia prosta. Zawsze zwraca wynik."""
    global _quota_blocked_until

    travel: TravelMode = mode if mode in ORS_PROFILE else "walk"

    if lat1 == lat2 and lon1 == lon2:
        return {
            "meters": 0,
            "minutes": 0,
            "path": [[lat1, lon1]],
            "geometry_source": "straight",
            "fallback_reason": "same_point",
            "mode": travel,
        }

    settings = get_settings()
    api_key = (settings.openrouteservice_api_key or "").strip()
    speed = _mps(travel, walk_mps if travel == "walk" else None)
    if not api_key:
        return _straight(lat1, lon1, lat2, lon2, travel, "no_api_key", speed_mps=speed)

    now = time.monotonic()
    if now < _quota_blocked_until:
        return _straight(lat1, lon1, lat2, lon2, travel, "quota_backoff", speed_mps=speed)

    url = f"{ORS_BASE}/{ORS_PROFILE[travel]}/geojson"
    try:
        with httpx.Client(timeout=8.0) as client:
            response = client.post(
                url,
                headers={
                    "Authorization": api_key,
                    "Content-Type": "application/json",
                },
                json={"coordinates": [[lon1, lat1], [lon2, lat2]]},
            )
        if response.status_code in (401, 403, 429):
            _quota_blocked_until = time.monotonic() + _QUOTA_BACKOFF_S
            logger.warning(
                "ORS %s (%s) — fallback do linii prostej na %ss",
                response.status_code,
                travel,
                _QUOTA_BACKOFF_S,
            )
            reason = "quota_or_auth" if response.status_code != 429 else "rate_limit"
            return _straight(lat1, lon1, lat2, lon2, travel, reason, speed_mps=speed)
        response.raise_for_status()
        payload = response.json()
        feature = (payload.get("features") or [None])[0]
        if not feature:
            return _straight(lat1, lon1, lat2, lon2, travel, "empty_ors", speed_mps=speed)

        coords = feature.get("geometry", {}).get("coordinates") or []
        path = [[float(lat), float(lon)] for lon, lat in coords]
        if len(path) < 2:
            return _straight(lat1, lon1, lat2, lon2, travel, "short_ors_path", speed_mps=speed)

        summary = (feature.get("properties") or {}).get("summary") or {}
        distance = summary.get("distance")
        duration = summary.get("duration")
        meters = int(round(float(distance))) if distance is not None else round(
            _haversine_m(lat1, lon1, lat2, lon2) * DETOUR
        )
        if duration is not None:
            minutes = max(1, int(math.ceil(float(duration) / 60))) if meters else 0
        else:
            minutes = math.ceil(meters / speed / 60) if meters and speed > 0 else 0

        return {
            "meters": meters,
            "minutes": minutes,
            "path": path,
            "geometry_source": "ors",
            "fallback_reason": None,
            "mode": travel,
        }
    except Exception as exc:  # noqa: BLE001 — UI ma dostać prostą trasę, nie crash
        logger.warning("ORS niedostępny (%s/%s) — linia prosta", travel, exc.__class__.__name__)
        return _straight(lat1, lon1, lat2, lon2, travel, "ors_error", speed_mps=speed)


def resolve_foot_route(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
    *,
    walk_mps: float = 4.5 * 1000 / 3600,
) -> dict[str, Any]:
    """Kompatybilność wsteczna — trasa piesza."""
    return resolve_route(lat1, lon1, lat2, lon2, mode="walk", walk_mps=walk_mps)
