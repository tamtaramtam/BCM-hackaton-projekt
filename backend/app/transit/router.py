"""Wyznaczanie trasy komunikacją ZTM: Connection Scan Algorithm + dojście pieszo.

Szukamy najwcześniejszego przyjazdu z punktu A do punktu B, z limitem przesiadek
(osobna "warstwa" etykiet dla każdej liczby przejazdów). Dojście pieszo liczymy
jako odległość w linii prostej × 1,3 (ulice nie są proste) przy zadanym tempie.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from app.transit.gtfs_build import CAN_ALIGHT, CAN_BOARD, haversine_m
from app.transit.store import TransitDay

DETOUR = 1.3
WALK_KMH = {"normal": 4.5, "slow": 3.0}
MIN_CHANGE_S = 60
SEARCH_WINDOW_S = 4 * 3600
PREFER_FEWER_TRANSFERS_S = 5 * 60  # do 5 min dłużej, jeśli mniej przesiadek
INF = math.inf


@dataclass
class RouteOptions:
    max_transfers: int = 2
    walk_speed: str = "normal"
    max_walk_m: int = 800
    wheelchair: bool = False

    @property
    def walk_mps(self) -> float:
        return WALK_KMH.get(self.walk_speed, WALK_KMH["normal"]) * 1000 / 3600


def walk_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    return round(haversine_m(lat1, lon1, lat2, lon2) * DETOUR)


def hhmm(seconds: float) -> str:
    seconds = int(seconds)
    return f"{(seconds // 3600) % 24:02d}:{(seconds % 3600) // 60:02d}"


def _stop_point(day: TransitDay, index: int) -> dict[str, Any]:
    stop = day.stops[index]
    return {"name": stop[1], "lat": stop[2], "lon": stop[3], "stop_id": stop[0]}


def _walk_leg(start: dict, end: dict, meters: int, depart: float, opts: RouteOptions) -> dict[str, Any]:
    from app.services.ors_routing import resolve_foot_route

    geometry = resolve_foot_route(
        float(start["lat"]),
        float(start["lon"]),
        float(end["lat"]),
        float(end["lon"]),
        walk_mps=opts.walk_mps,
    )
    # ORS ma pierwszeństwo; bez klucza / limitu = prosta z szacunkiem meters
    use_meters = int(geometry["meters"]) if geometry.get("geometry_source") == "ors" else meters
    use_minutes = (
        int(geometry["minutes"])
        if geometry.get("geometry_source") == "ors"
        else (math.ceil(use_meters / opts.walk_mps / 60) if use_meters else 0)
    )
    return {
        "type": "walk",
        "from": start,
        "to": end,
        "meters": use_meters,
        "minutes": use_minutes,
        "depart": hhmm(depart),
        "arrive": hhmm(depart + use_minutes * 60),
        "path": geometry.get("path")
        or [[float(start["lat"]), float(start["lon"])], [float(end["lat"]), float(end["lon"])]],
        "geometry_source": geometry.get("geometry_source", "straight"),
    }


def _ride_leg(day: TransitDay, trip: int, board_idx: int, alight_idx: int) -> dict[str, Any]:
    line, headsign, wheelchair = day.trips[trip][:3]
    mode = day.trips[trip][3] if len(day.trips[trip]) > 3 else None  # starsze pliki rozkładu nie mają typu
    indices = [i for i in day.trip_connections[trip] if board_idx <= i <= alight_idx]
    board, alight = day.connections[board_idx], day.connections[alight_idx]
    stops = [_stop_point(day, day.connections[indices[0]][0])] + [_stop_point(day, day.connections[i][1]) for i in indices]
    return {
        "type": "ride",
        "line": line,
        "mode": mode,  # tram / bus / None
        "headsign": headsign,
        "wheelchair_accessible": None if wheelchair is None else bool(wheelchair),
        "from": stops[0],
        "to": stops[-1],
        "depart": hhmm(board[2]),
        "arrive": hhmm(alight[3]),
        "stops_count": len(indices),
        "path": [[s["lat"], s["lon"]] for s in stops],
    }


def plan_route(
    day: TransitDay,
    origin: tuple[float, float],
    destination: tuple[float, float],
    depart_s: int,
    opts: RouteOptions | None = None,
    origin_name: str = "Start",
    destination_name: str = "Cel",
) -> dict[str, Any] | None:
    """Trasa (słownik gotowy do JSON) albo None, gdy nie da się dojechać w oknie wyszukiwania."""
    opts = opts or RouteOptions()
    start_point = {"name": origin_name, "lat": origin[0], "lon": origin[1]}
    end_point = {"name": destination_name, "lat": destination[0], "lon": destination[1]}

    direct_m = walk_meters(*origin, *destination)
    walk_only_arrival = depart_s + direct_m / opts.walk_mps

    access = {}
    egress = {}
    for index, stop in enumerate(day.stops):
        m_from = walk_meters(origin[0], origin[1], stop[2], stop[3])
        if m_from <= opts.max_walk_m:
            access[index] = m_from
        m_to = walk_meters(stop[2], stop[3], destination[0], destination[1])
        if m_to <= opts.max_walk_m:
            egress[index] = m_to

    levels = max(0, opts.max_transfers) + 1
    arrival: list[dict[int, float]] = [dict() for _ in range(levels + 1)]
    parent: list[dict[int, tuple]] = [dict() for _ in range(levels + 1)]
    boarded: list[dict[int, int]] = [dict() for _ in range(levels + 1)]
    for stop, meters in access.items():
        arrival[0][stop] = depart_s + meters / opts.walk_mps
        parent[0][stop] = ("access", meters)

    # Osoby wolniej chodzące: cała trasa pieszo tylko w granicach max_walk_m
    walk_allowed = direct_m <= (opts.max_walk_m if opts.walk_speed == "slow" else max(opts.max_walk_m * 2, 1500))
    best_arrival = walk_only_arrival if walk_allowed else INF
    best_by_level: list[tuple[float, int | None]] = [(INF, None)] * (levels + 1)
    limit = depart_s + SEARCH_WINDOW_S
    conns = day.connections

    for idx in range(day.first_connection_at(depart_s), len(conns)):
        dep_stop, arr_stop, dep, arr, trip, flags = conns[idx]
        if dep > min(best_arrival, limit):
            break
        if opts.wheelchair and day.trips[trip][2] != 1:
            continue
        for k in range(1, levels + 1):
            if trip not in boarded[k]:
                if not flags & CAN_BOARD:
                    continue
                ready = arrival[k - 1].get(dep_stop)
                if ready is None:
                    continue
                change = MIN_CHANGE_S if parent[k - 1][dep_stop][0] == "ride" else 0
                if ready + change > dep:
                    continue
                boarded[k][trip] = idx
            if not flags & CAN_ALIGHT or arr >= arrival[k].get(arr_stop, INF):
                continue
            arrival[k][arr_stop] = arr
            parent[k][arr_stop] = ("ride", trip, boarded[k][trip], idx)
            reached = [(arr_stop, arr)]
            for neighbour, meters in day.footpaths.get(arr_stop, ()):
                walk_arrival = arr + MIN_CHANGE_S + meters * DETOUR / opts.walk_mps
                if walk_arrival < arrival[k].get(neighbour, INF):
                    arrival[k][neighbour] = walk_arrival
                    parent[k][neighbour] = ("walk", arr_stop, round(meters * DETOUR))
                    reached.append((neighbour, walk_arrival))
            for stop, at in reached:
                if stop in egress:
                    total = at + egress[stop] / opts.walk_mps
                    if total < best_by_level[k][0]:
                        best_by_level[k] = (total, stop)
                    best_arrival = min(best_arrival, total)

    candidates = [(t, k, s) for k, (t, s) in enumerate(best_by_level) if s is not None]
    if walk_allowed:
        candidates.append((walk_only_arrival, 0, None))
    if not candidates:
        return None
    # Najmniej przejazdów spośród tras najwyżej kilka minut wolniejszych od najszybszej
    earliest = min(c[0] for c in candidates)
    total, level, stop = min((c for c in candidates if c[0] <= earliest + PREFER_FEWER_TRANSFERS_S),
                             key=lambda c: (c[1], c[0]))
    if stop is None:  # tylko pieszo
        leg = _walk_leg(start_point, end_point, direct_m, depart_s, opts)
        return _summary([leg], depart_s, depart_s + leg["minutes"] * 60, 0)

    legs: list[dict[str, Any]] = []
    egress_arrival = arrival[level][stop]
    tail = _walk_leg(_stop_point(day, stop), end_point, egress[stop], egress_arrival, opts)
    k = level
    while True:
        node = parent[k][stop]
        if node[0] == "access":
            break
        if node[0] == "walk":
            legs.append(("walk", node[1], stop, node[2], k))
            stop = node[1]
        else:
            _, trip, board_idx, alight_idx = node
            legs.append(("ride", trip, board_idx, alight_idx))
            stop = conns[board_idx][0]
            k -= 1
    legs.reverse()

    first_ride = next(l for l in legs if l[0] == "ride")
    board_time = conns[first_ride[2]][2]
    leave_at = board_time - access[stop] / opts.walk_mps  # wychodzimy tak, żeby nie czekać na przystanku
    out = [_walk_leg(start_point, _stop_point(day, stop), access[stop], leave_at, opts)]
    for leg in legs:
        if leg[0] == "ride":
            out.append(_ride_leg(day, leg[1], leg[2], leg[3]))
        else:
            _, from_stop, to_stop, meters, lvl = leg
            out.append(_walk_leg(_stop_point(day, from_stop), _stop_point(day, to_stop), meters,
                                 arrival[lvl][from_stop] + MIN_CHANGE_S, opts))
    out.append(tail)
    out = [leg for leg in out if not (leg["type"] == "walk" and leg["meters"] == 0)]
    transfers = sum(1 for leg in out if leg["type"] == "ride") - 1
    arrive = egress_arrival + tail["minutes"] * 60  # spójnie z minutami ostatniego odcinka
    return _summary(out, leave_at, arrive, transfers)


def _summary(legs: list[dict[str, Any]], depart: float, arrive: float, transfers: int) -> dict[str, Any]:
    rides = [leg for leg in legs if leg["type"] == "ride"]
    return {
        "depart": hhmm(depart),
        "arrive": hhmm(arrive),
        "depart_s": int(depart),
        "arrive_s": int(math.ceil(arrive)),
        "duration_min": math.ceil((arrive - depart) / 60),
        "transfers": max(0, transfers),
        "walk_meters": sum(leg["meters"] for leg in legs if leg["type"] == "walk"),
        "lines": [leg["line"] for leg in rides],
        "modes": [leg.get("mode") for leg in rides],
        "legs": legs,
    }


def describe_route(route: dict[str, Any]) -> str:
    """Krótki opis po polsku (dla UI i agenta głosowego)."""
    rides = [leg for leg in route["legs"] if leg["type"] == "ride"]
    if not rides:
        return f"Pieszo ok. {route['duration_min']} min ({route['walk_meters']} m)."
    vehicle = {"tram": "tramwajem", "bus": "autobusem"}
    parts = [f"{vehicle.get(r.get('mode'), 'linią')} {r['line']} z przystanku {r['from']['name']} o {r['depart']} "
             f"do {r['to']['name']}" for r in rides]
    return f"Wyjście o {route['depart']}, " + ", potem ".join(parts) + f"; na miejscu o {route['arrive']}."
