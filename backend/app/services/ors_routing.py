"""Routing pieszy OpenRouteService z cichym fallbackiem do linii prostej.

Nigdy nie rzuca wyjątku na zewnątrz — przy braku klucza, 429/403, timeoutcie
albo błędzie sieci zwraca odcinek prosty (haversine × detour).
"""

from __future__ import annotations

import logging
import math
import time
from typing import Any

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

# Stary host api.openrouteservice.org jest wyłączony (410) — HeiGIT:
ORS_URL = "https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson"
DETOUR = 1.3
# Po wyczerpaniu limitu nie spamujemy ORS przez chwilę
_QUOTA_BACKOFF_S = 5 * 60
_quota_blocked_until = 0.0


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def _straight(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
    walk_mps: float,
    reason: str,
) -> dict[str, Any]:
    meters = max(0, round(_haversine_m(lat1, lon1, lat2, lon2) * DETOUR))
    minutes = math.ceil(meters / walk_mps / 60) if meters and walk_mps > 0 else 0
    return {
        "meters": meters,
        "minutes": minutes,
        "path": [[lat1, lon1], [lat2, lon2]],
        "geometry_source": "straight",
        "fallback_reason": reason,
    }


def resolve_foot_route(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
    *,
    walk_mps: float = 4.5 * 1000 / 3600,
) -> dict[str, Any]:
    """Trasa piesza: ORS po chodnikach/drogach albo linia prosta. Zawsze zwraca wynik."""
    global _quota_blocked_until

    if lat1 == lat2 and lon1 == lon2:
        return {
            "meters": 0,
            "minutes": 0,
            "path": [[lat1, lon1]],
            "geometry_source": "straight",
            "fallback_reason": "same_point",
        }

    settings = get_settings()
    api_key = (settings.openrouteservice_api_key or "").strip()
    if not api_key:
        return _straight(lat1, lon1, lat2, lon2, walk_mps, "no_api_key")

    now = time.monotonic()
    if now < _quota_blocked_until:
        return _straight(lat1, lon1, lat2, lon2, walk_mps, "quota_backoff")

    try:
        with httpx.Client(timeout=8.0) as client:
            response = client.post(
                ORS_URL,
                headers={
                    "Authorization": api_key,
                    "Content-Type": "application/json",
                },
                json={"coordinates": [[lon1, lat1], [lon2, lat2]]},
            )
        if response.status_code in (401, 403, 429):
            _quota_blocked_until = time.monotonic() + _QUOTA_BACKOFF_S
            logger.warning(
                "ORS %s — fallback do linii prostej na %ss",
                response.status_code,
                _QUOTA_BACKOFF_S,
            )
            reason = "quota_or_auth" if response.status_code != 429 else "rate_limit"
            return _straight(lat1, lon1, lat2, lon2, walk_mps, reason)
        response.raise_for_status()
        payload = response.json()
        feature = (payload.get("features") or [None])[0]
        if not feature:
            return _straight(lat1, lon1, lat2, lon2, walk_mps, "empty_ors")

        coords = feature.get("geometry", {}).get("coordinates") or []
        path = [[float(lat), float(lon)] for lon, lat in coords]
        if len(path) < 2:
            return _straight(lat1, lon1, lat2, lon2, walk_mps, "short_ors_path")

        summary = (feature.get("properties") or {}).get("summary") or {}
        distance = summary.get("distance")
        duration = summary.get("duration")
        meters = int(round(float(distance))) if distance is not None else round(
            _haversine_m(lat1, lon1, lat2, lon2) * DETOUR
        )
        if duration is not None:
            minutes = max(1, int(math.ceil(float(duration) / 60))) if meters else 0
        else:
            minutes = math.ceil(meters / walk_mps / 60) if meters and walk_mps > 0 else 0

        return {
            "meters": meters,
            "minutes": minutes,
            "path": path,
            "geometry_source": "ors",
            "fallback_reason": None,
        }
    except Exception as exc:  # noqa: BLE001 — UI ma dostać prostą trasę, nie crash
        logger.warning("ORS niedostępny (%s) — linia prosta", exc.__class__.__name__)
        return _straight(lat1, lon1, lat2, lon2, walk_mps, "ors_error")
