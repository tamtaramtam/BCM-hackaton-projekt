"""Buduje dzienne pliki rozkładu ZTM Gdańsk z GTFS (Mobility Database mdb-2093, licencja CC0).

    cd backend
    python -m app.transit.gtfs_build --days 3            # dziś + 2 kolejne dni
    python -m app.transit.gtfs_build --date 2026-12-05   # konkretny dzień

Wynik: ``backend/transit_data/transit_YYYYMMDD.json.gz`` (ok. 1–2 MB na dzień):
- ``stops``: [id, nazwa, lat, lon, kod]
- ``trips``: [linia, kierunek, wózek (1/0/None)]
- ``connections``: [przystanek_z, przystanek_do, odjazd_s, przyjazd_s, kurs, flagi] posortowane po odjeździe
  (czasy w sekundach od północy dnia usługi, mogą przekraczać 24 h; flagi: 1 = można wsiąść, 2 = można wysiąść)
- ``footpaths``: [przystanek_a, przystanek_b, metry] dla przystanków ≤ 300 m od siebie

Źródło pliku GTFS: z ``MOBILITY_DB_REFRESH_TOKEN`` — najnowszy zbiór z API Mobility Database,
bez tokenu — bezpośredni link producenta (ZTM Gdańsk w portalu Otwarte Dane Gdańsk).
"""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import math
import sys
import time as _time
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import httpx

from app.config import get_settings
from app.scrapers.common import USER_AGENT, WARSAW

FEED_ID = "mdb-2093"
PRODUCER_URL = (
    "https://ckan.multimediagdansk.pl/dataset/c24aa637-3619-4dc2-a171-a23eec8f2172/"
    "resource/30e783e4-2bec-4a7d-bb22-ee3e3b26ca96/download/gtfsgoogle.zip"
)
MOBILITY_API = "https://api.mobilitydatabase.org/v1"
FOOTPATH_MAX_M = 300
CAN_BOARD, CAN_ALIGHT = 1, 2
FORMAT_VERSION = 1


def default_data_dir() -> Path:
    configured = get_settings().transit_data_dir
    return Path(configured) if configured else Path(__file__).resolve().parents[2] / "transit_data"


def day_file(directory: Path, day: date) -> Path:
    return directory / f"transit_{day:%Y%m%d}.json.gz"


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def route_mode(route_type: str | None) -> str | None:
    """GTFS route_type -> 'tram' / 'bus' / 'rail' / 'ferry' (także typy rozszerzone, np. 900 = tramwaj)."""
    try:
        value = int(route_type or "")
    except ValueError:
        return None
    if value == 0 or 900 <= value < 1000:
        return "tram"
    if value == 3 or 700 <= value < 800:
        return "bus"
    if value == 2 or 100 <= value < 200:
        return "rail"
    if value == 4 or 1000 <= value < 1100:
        return "ferry"
    return None


def gtfs_seconds(value: str) -> int:
    h, m, s = (int(part) for part in value.strip().split(":"))
    return h * 3600 + m * 60 + s


def resolve_feed_url(client: httpx.Client) -> tuple[str, str]:
    """(url, opis źródła). Najpierw Mobility Database (gdy jest token), potem producent."""
    token = get_settings().mobility_db_refresh_token
    if token:
        try:
            access = client.post(f"{MOBILITY_API}/tokens", json={"refresh_token": token}).json()["access_token"]
            feed = client.get(
                f"{MOBILITY_API}/gtfs_feeds/{FEED_ID}", headers={"Authorization": f"Bearer {access}"}
            ).json()
            hosted = (feed.get("latest_dataset") or {}).get("hosted_url")
            if hosted:
                return hosted, f"Mobility Database {FEED_ID} (latest_dataset)"
        except Exception as exc:  # noqa: BLE001 - spadamy do linku producenta
            print(f"Mobility Database API niedostępne ({exc}) — używam linku producenta", file=sys.stderr)
    return PRODUCER_URL, "ZTM Gdańsk (Otwarte Dane Gdańsk, link producenta z Mobility Database)"


def _reader(archive: zipfile.ZipFile, name: str):
    return csv.DictReader(io.TextIOWrapper(archive.open(name), "utf-8-sig"))


def _footpaths(stops: list[list]) -> list[list[int]]:
    """Pary przystanków ≤ FOOTPATH_MAX_M (siatka ~550 m, żeby nie liczyć wszystkich par)."""
    cell = 0.005
    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for index, stop in enumerate(stops):
        grid[(int(stop[2] / cell), int(stop[3] / cell))].append(index)
    paths = []
    for (gx, gy), members in grid.items():
        neighbours = [j for dx in (-1, 0, 1) for dy in (-1, 0, 1) for j in grid.get((gx + dx, gy + dy), [])]
        for i in members:
            for j in neighbours:
                if i < j:
                    meters = haversine_m(stops[i][2], stops[i][3], stops[j][2], stops[j][3])
                    if meters <= FOOTPATH_MAX_M:
                        paths.append([i, j, round(meters)])
    return paths


def build_days(zip_bytes: bytes, days: list[date], source: str) -> dict[date, dict]:
    archive = zipfile.ZipFile(io.BytesIO(zip_bytes))
    wanted = {d.strftime("%Y%m%d"): d for d in days}

    service_days: dict[str, set[date]] = defaultdict(set)
    if "calendar.txt" in archive.namelist():
        weekday_cols = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
        for row in _reader(archive, "calendar.txt"):
            start, end = row["start_date"], row["end_date"]
            for key, d in wanted.items():
                if start <= key <= end and row[weekday_cols[d.weekday()]] == "1":
                    service_days[row["service_id"]].add(d)
    if "calendar_dates.txt" in archive.namelist():
        for row in _reader(archive, "calendar_dates.txt"):
            if row["date"] in wanted:
                d = wanted[row["date"]]
                if row["exception_type"] == "1":
                    service_days[row["service_id"]].add(d)
                elif row["exception_type"] == "2":
                    service_days[row["service_id"]].discard(d)

    stops = []
    stop_index: dict[str, int] = {}
    for row in _reader(archive, "stops.txt"):
        try:
            lat, lon = float(row["stop_lat"]), float(row["stop_lon"])
        except (TypeError, ValueError):
            continue
        stop_index[row["stop_id"]] = len(stops)
        stops.append([row["stop_id"], row["stop_name"].strip(), round(lat, 6), round(lon, 6), row.get("stop_code") or None])

    routes: dict[str, str] = {}
    route_modes: dict[str, str | None] = {}
    for row in _reader(archive, "routes.txt"):
        routes[row["route_id"]] = (row.get("route_short_name") or row.get("route_long_name") or row["route_id"]).strip()
        route_modes[row["route_id"]] = route_mode(row.get("route_type"))

    trip_days: dict[str, set[date]] = {}
    trip_info: dict[str, list] = {}
    for row in _reader(archive, "trips.txt"):
        active = service_days.get(row["service_id"])
        if active:
            trip_days[row["trip_id"]] = active
            wheelchair = row.get("wheelchair_accessible")
            trip_info[row["trip_id"]] = [
                routes.get(row["route_id"], row["route_id"]),
                (row.get("trip_headsign") or "").strip() or None,
                1 if wheelchair == "1" else 0 if wheelchair == "2" else None,
                route_modes.get(row["route_id"]),
            ]

    stop_times: dict[str, list[tuple[int, int, int, int, int]]] = defaultdict(list)
    for row in _reader(archive, "stop_times.txt"):
        trip_id = row["trip_id"]
        if trip_id not in trip_days or row["stop_id"] not in stop_index:
            continue
        stop_times[trip_id].append((
            int(row["stop_sequence"]),
            stop_index[row["stop_id"]],
            gtfs_seconds(row["arrival_time"] or row["departure_time"]),
            gtfs_seconds(row["departure_time"] or row["arrival_time"]),
            (CAN_BOARD if row.get("pickup_type", "0") in ("", "0") else 0)
            | (CAN_ALIGHT if row.get("drop_off_type", "0") in ("", "0") else 0),
        ))

    footpaths = _footpaths(stops)
    built_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    result: dict[date, dict] = {}
    for d in days:
        trips: list[list] = []
        connections: list[list[int]] = []
        for trip_id, rows in stop_times.items():
            if d not in trip_days[trip_id]:
                continue
            trip_idx = len(trips)
            trips.append(trip_info[trip_id])
            rows.sort()
            for a, b in zip(rows, rows[1:]):
                flags = (CAN_BOARD if a[4] & CAN_BOARD else 0) | (CAN_ALIGHT if b[4] & CAN_ALIGHT else 0)
                connections.append([a[1], b[1], a[3], b[2], trip_idx, flags])
        connections.sort(key=lambda c: (c[2], c[3]))
        result[d] = {
            "version": FORMAT_VERSION,
            "date": d.isoformat(),
            "feed": {"id": FEED_ID, "source": source, "license": "CC0-1.0", "built_at": built_at},
            "stops": stops,
            "trips": trips,
            "connections": connections,
            "footpaths": footpaths,
        }
    return result


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    parser = argparse.ArgumentParser(description="Buduje dzienne pliki rozkładu ZTM Gdańsk")
    parser.add_argument("--days", type=int, default=3, help="ile dni od dziś (domyślnie 3)")
    parser.add_argument("--date", type=date.fromisoformat, default=None, help="konkretny dzień RRRR-MM-DD")
    parser.add_argument("--out", type=Path, default=None, help="katalog wyjściowy (domyślnie backend/transit_data)")
    args = parser.parse_args()

    today = datetime.now(WARSAW).date()
    days = [args.date] if args.date else [today + timedelta(days=i) for i in range(max(1, args.days))]
    out = args.out or default_data_dir()
    out.mkdir(parents=True, exist_ok=True)

    started = _time.monotonic()
    with httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True, timeout=180) as client:
        url, source = resolve_feed_url(client)
        print(f"Pobieram GTFS: {url}")
        response = client.get(url)
        response.raise_for_status()
    print(f"GTFS: {len(response.content) / 1e6:.1f} MB ({source})")

    for d, payload in build_days(response.content, days, source).items():
        path = day_file(out, d)
        with gzip.open(path, "wt", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
        print(f"{d}: kursów {len(payload['trips'])}, połączeń {len(payload['connections'])}, "
              f"przejść pieszych {len(payload['footpaths'])} -> {path} ({path.stat().st_size / 1e6:.1f} MB)")
        if not payload["connections"]:
            print(f"  UWAGA: brak kursów w rozkładzie na {d} (plik GTFS może nie obejmować tego dnia)")
    print(f"Gotowe w {_time.monotonic() - started:.0f} s")


if __name__ == "__main__":
    main()
