"""Rozkład ZTM: budowanie pliku dnia z GTFS i wyszukiwanie tras — na syntetycznym mini-GTFS."""

import io
import zipfile
from datetime import date

from app.transit.gtfs_build import CAN_ALIGHT, CAN_BOARD, build_days, gtfs_seconds
from app.transit.places import group_name, search_stops
from app.transit.router import RouteOptions, describe_route, plan_route
from app.transit.store import TransitDay

DAY = date(2026, 12, 5)

# Przystanki na jednej linii wschód-zachód, ~1,3 km od siebie (0.02° długości ≈ 1,3 km)
STOPS = """stop_id,stop_name,stop_lat,stop_lon,stop_code
A,Alfa 01,54.35,18.50,A
B,Beta 01,54.35,18.52,B
B2,Beta 02,54.3502,18.5203,B2
C,Gamma 01,54.35,18.54,C
D,Delta 01,54.35,18.56,D
"""
ROUTES = """route_id,agency_id,route_short_name,route_long_name,route_desc,route_type
L1,0,1,,,0
L2,0,2,,,3
L3,0,3,,,3
"""
TRIPS = """route_id,service_id,trip_id,trip_headsign,trip_short_name,direction_id,shape_id,wheelchair_accessible
L1,S,T1,Beta,,0,,1
L2,S,T2,Delta,,0,,2
L3,S,T3,Delta,,0,,1
L1,X,TX,Inny dzień,,0,,1
"""
STOP_TIMES = """trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type
T1,10:00:00,10:00:00,A,0,0,1
T1,10:05:00,10:05:00,B,1,0,0
T2,10:08:00,10:08:00,B2,0,0,1
T2,10:12:00,10:12:00,C,1,0,0
T2,10:16:00,10:16:00,D,2,0,0
T3,10:20:00,10:20:00,A,0,0,1
T3,10:40:00,10:40:00,D,1,0,0
TX,10:00:00,10:00:00,A,0,0,0
TX,10:01:00,10:01:00,D,1,0,0
"""
CALENDAR_DATES = """service_id,date,exception_type
S,20261205,1
X,20261206,1
"""


def gtfs_zip() -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, content in {
            "stops.txt": STOPS, "routes.txt": ROUTES, "trips.txt": TRIPS,
            "stop_times.txt": STOP_TIMES, "calendar_dates.txt": CALENDAR_DATES,
        }.items():
            archive.writestr(name, content)
    return buffer.getvalue()


def transit_day() -> TransitDay:
    return TransitDay.from_payload(build_days(gtfs_zip(), [DAY], "test")[DAY])


A, D = (54.35, 18.50), (54.35, 18.56)


def test_gtfs_seconds_over_midnight():
    assert gtfs_seconds("26:30:00") == 26 * 3600 + 30 * 60


def test_build_day_only_active_services_and_flags():
    payload = build_days(gtfs_zip(), [DAY], "test")[DAY]
    assert len(payload["trips"]) == 3  # TX jeździ innego dnia
    first = payload["connections"][0]
    assert first[2] == gtfs_seconds("10:00:00")
    assert first[5] == CAN_BOARD | CAN_ALIGHT  # wsiadanie na A, wysiadanie na B
    stop_ids = [s[0] for s in payload["stops"]]
    pair = {stop_ids.index("B"), stop_ids.index("B2")}
    assert any({a, b} == pair for a, b, _ in payload["footpaths"])  # Beta 01 <-> Beta 02 pieszo


def test_route_with_transfer_is_fastest():
    route = plan_route(transit_day(), A, D, 9 * 3600 + 55 * 60, RouteOptions(max_walk_m=200))
    assert route["lines"] == ["1", "2"] and route["transfers"] == 1
    rides = [leg for leg in route["legs"] if leg["type"] == "ride"]
    assert (rides[0]["depart"], rides[-1]["arrive"]) == ("10:00", "10:16")
    assert any(leg["type"] == "walk" and leg["from"]["name"] == "Beta 01" for leg in route["legs"])  # przejście na Beta 02
    assert "tramwajem 1" in describe_route(route)  # route_type 0 = tramwaj
    assert route["modes"] == ["tram", "bus"]


def test_max_transfers_zero_takes_direct_line():
    route = plan_route(transit_day(), A, D, 9 * 3600 + 55 * 60, RouteOptions(max_walk_m=200, max_transfers=0))
    assert route["lines"] == ["3"] and route["transfers"] == 0
    assert route["arrive"] == "10:40"


def test_wheelchair_skips_inaccessible_trips():
    route = plan_route(transit_day(), A, D, 9 * 3600 + 55 * 60, RouteOptions(max_walk_m=200, wheelchair=True))
    assert route["lines"] == ["3"]  # T2 ma wheelchair_accessible=2


def test_walk_only_for_short_distance_and_none_when_unreachable():
    near = plan_route(transit_day(), A, (54.351, 18.501), 10 * 3600)
    assert near["lines"] == [] and near["legs"][0]["type"] == "walk"
    assert plan_route(transit_day(), A, D, 11 * 3600, RouteOptions(max_walk_m=200)) is None  # po ostatnim kursie


def test_stop_groups_and_search():
    assert group_name("Plac Solidarności 01") == "Plac Solidarności"
    results = search_stops(transit_day(), "bet")
    assert results[0]["name"] == "Beta" and results[0]["stops"] == 2
