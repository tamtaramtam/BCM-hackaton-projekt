"""Plan całego dnia (C1) z planem B na deszcz (C4).

Algorytm zachłanny i deterministyczny:
1. kandydaci = wydarzenia z ``search_events`` na dany dzień (okno godzin, budżet, filtry) ze współrzędnymi,
2. od punktu startu wybieramy kolejne wydarzenie z najlepszym wynikiem (krótki dojazd, mało czekania,
   dopasowanie do filtrów), na które zdążymy (przyjazd + zapas <= początek),
3. między punktami: dojazd ZTM (``transit.router``) i przerwy, gdy jest luka.

Zasady uczciwości:
- dane wydarzenia są ze źródła; jeśli źródło nie podaje końca, planer przyjmuje SZACOWANY czas pobytu
  (``end_time_estimated = true``) — to założenie planu, nie dana wydarzenia,
- przy deszczu lub śniegu (prognoza) wydarzenia nie-pod-dachem zastępujemy alternatywą pod dachem.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any

from app.attractions.opening_hours import format_ranges, hours_on
from app.models.attraction import Attraction
from app.models.event import AudienceTag, Event, EventType
from app.services.accessibility import analyze_notes, analyze_osm_tags, has_mobility_barrier
from app.services.event_query import EventFilters, schedule_precision, search_events
from app.services.indoor import classify
from app.services.profile_mapping import ProfileEffects, discount_note, route_mode_bonus, score_and_reasons
from app.services.reservation import analyze_attraction_reservation, analyze_event_reservation
from app.services.weather import DayForecast
from app.transit.router import RouteOptions, hhmm, plan_route, walk_meters
from app.transit.store import TransitDay

BUFFER_MIN = 10  # zapas przed wydarzeniem
BREAK_MIN = 30  # luka >= tyle -> blok "przerwa"
CLOSER_TRAVEL_MIN = 20
NO_EVENING_END = time(18, 0)
DEFAULT_MAX_ITEMS = 3
ESTIMATED_MINUTES: dict[EventType, int] = {
    EventType.KONCERT: 120,
    EventType.SPEKTAKL: 120,
    EventType.FILM: 120,
    EventType.WYSTAVA: 60,
    EventType.WARSZTAT: 90,
    EventType.SPOTKANIE: 90,
}
DEFAULT_ESTIMATE_MIN = 90

MODIFIERS: dict[str, dict[str, str]] = {
    "closer": {"label": "Coś bliżej", "description": f"Dojazd do każdego punktu najwyżej {CLOSER_TRAVEL_MIN} min"},
    "no_evening": {"label": "Bez wieczoru", "description": f"Koniec planu najpóźniej o {NO_EVENING_END:%H:%M}"},
    "cheaper": {"label": "Taniej", "description": "Tylko wydarzenia potwierdzone jako bezpłatne"},
    "indoor_only": {"label": "Tylko pod dachem", "description": "Tylko wydarzenia pod dachem (np. gdy pada)"},
    "fewer_transfers": {"label": "Bez przesiadek", "description": "Dojazd bez przesiadek"},
    "slower": {"label": "Wolniejsze tempo", "description": "Wolniejszy marsz, mniej chodzenia"},
    "shorter": {"label": "Mniej punktów", "description": "O jeden punkt mniej"},
}


@dataclass
class Mobility:
    max_transfers: int = 2
    walk_speed: str = "normal"
    max_walk_m: int = 800
    wheelchair: bool = False
    # transit = ZTM+pieszo; walk/bike/car = wyłącznie ten środek (ORS)
    mode: str = "transit"


@dataclass
class PlanRequest:
    start: tuple[float, float]
    start_name: str
    day: date
    time_from: time
    time_to: time
    budget: float | None = None
    types: list[EventType] = field(default_factory=list)
    audience: list[AudienceTag] = field(default_factory=list)
    q: str | None = None
    accessible_only: bool = False
    mobility: Mobility = field(default_factory=Mobility)
    modifiers: list[str] = field(default_factory=list)
    exclude_event_ids: list[str] = field(default_factory=list)
    keep_event_ids: list[str] = field(default_factory=list)
    weather_aware: bool = True
    max_items: int = DEFAULT_MAX_ITEMS
    profile: ProfileEffects = field(default_factory=ProfileEffects)


@dataclass
class Applied:
    time_to: time
    max_travel_min: int | None = None
    free_only: bool = False
    indoor_only: bool = False
    max_transfers: int = 2
    walk_speed: str = "normal"
    max_walk_m: int = 800
    max_items: int = DEFAULT_MAX_ITEMS

    def to_dict(self) -> dict[str, Any]:
        return {
            "time_to": f"{self.time_to:%H:%M}",
            "max_travel_min": self.max_travel_min,
            "free_only": self.free_only,
            "indoor_only": self.indoor_only,
            "max_transfers": self.max_transfers,
            "walk_speed": self.walk_speed,
            "max_walk_m": self.max_walk_m,
            "max_items": self.max_items,
        }


def apply_modifiers(req: PlanRequest) -> Applied:
    applied = Applied(
        time_to=req.time_to,
        max_transfers=req.mobility.max_transfers,
        walk_speed=req.mobility.walk_speed,
        max_walk_m=req.mobility.max_walk_m,
        max_items=req.max_items,
    )
    for modifier in req.modifiers:
        if modifier == "closer":
            applied.max_travel_min = CLOSER_TRAVEL_MIN
        elif modifier == "no_evening":
            applied.time_to = min(applied.time_to, NO_EVENING_END)
        elif modifier == "cheaper":
            applied.free_only = True
        elif modifier == "indoor_only":
            applied.indoor_only = True
        elif modifier == "fewer_transfers":
            applied.max_transfers = min(applied.max_transfers, 0)
        elif modifier == "slower":
            applied.walk_speed = "slow"
            applied.max_walk_m = min(applied.max_walk_m, 500)
        elif modifier == "shorter":
            applied.max_items = max(1, applied.max_items - 1)
    return applied


def _secs(t: time) -> int:
    return t.hour * 3600 + t.minute * 60


def _event_slot(event: Event, day: date) -> tuple[int | None, int | None, bool, bool]:
    """(start_s, end_s, end_estimated, flexible) — flexible = wystawa/zakres bez stałej godziny."""
    start = event.start_time
    for entry in event.opening_hours:
        if entry.note is None and entry.opens_at and (entry.on_date == day or entry.weekday == day.weekday()):
            start = entry.opens_at
            break
    estimate = ESTIMATED_MINUTES.get(event.specification.event_type, DEFAULT_ESTIMATE_MIN) * 60
    flexible = schedule_precision(event) == "range" and event.specification.event_type == EventType.WYSTAVA
    if start is None:
        return None, None, True, flexible
    start_s = _secs(start)
    if event.end_time and event.end_time > start and not flexible:
        return start_s, _secs(event.end_time), False, False
    if flexible:
        # Wystawa: godzina ze źródła to otwarcie, end_time to zamknięcie — wizyta to szacowany czas pobytu
        close_s = _secs(event.end_time) if event.end_time and event.end_time > start else None
        return start_s, close_s, True, True
    return start_s, start_s + estimate, True, False


def is_online(event: Event) -> bool:
    text = " ".join(filter(None, [event.title, event.location.name, event.location.raw, event.location.city,
                                  event.category, " ".join(event.specification.tags)])).lower()
    return bool(re.search(r"\bonline\b", text))


def _price(event: Event) -> float | None:
    if event.price.is_free:
        return 0.0
    return event.price.amount_min


@dataclass
class Candidate:
    event: Event
    indoor: bool | None
    indoor_basis: str
    start_s: int | None
    end_s: int | None
    end_estimated: bool
    flexible: bool
    visit_s: int = ESTIMATED_MINUTES[EventType.WYSTAVA] * 60
    attraction: Attraction | None = None  # miejsce stałe z OSM (event to wtedy jego odwzorowanie)
    accessibility: dict[str, Any] = field(default_factory=dict)


ATTRACTION_PENALTY = 25  # wydarzenia mają pierwszeństwo, miejsca wypełniają luki
GASTRO_KINDS = {"kawiarnia", "restauracja"}
GASTRO_PENALTY = 12  # kawiarnia / restauracja jako uzupełnienie (maks. 1 w planie, chyba że użytkownik wybrał ręcznie)
# Kluby/siłownie z OSM często wymagają karnetu — są w /api/attractions, ale nie trafiają do planu
PLANNER_SKIPPED_KINDS = {"obiekt_sportowy"}


def attraction_candidates(attractions: list[Attraction], req: PlanRequest, applied: Applied) -> list[Candidate]:
    """Miejsca stałe otwarte w danym dniu — tylko ze ZNANYMI godzinami otwarcia z OSM."""
    excluded = set(req.exclude_event_ids)
    result = []
    for a in attractions:
        if a.id in excluded or not a.hours_known or a.kind in PLANNER_SKIPPED_KINDS:
            continue
        if req.budget == 0 and a.is_free is not True:
            continue  # budżet 0 zł: tylko miejsca z potwierdzonym wstępem wolnym
        if applied.indoor_only and a.indoor is not True:
            continue
        if applied.free_only and a.is_free is not True:
            continue
        if (req.accessible_only or req.profile.accessible_places_only) and a.wheelchair not in ("yes", "limited"):
            continue
        if req.q and req.q.lower() not in f"{a.name} {a.kind_label}".lower():
            continue
        ranges = hours_on(a.opening_hours_raw, req.day) or []
        window = [(o, c) for o, c in ranges if o < applied.time_to and c > req.time_from]
        if not window:
            continue
        opens, closes = window[0]
        event = Event(
            id=a.id,
            title=a.name,
            location={"name": a.name, "address": a.address, "city": "Gdańsk",
                      "latitude": a.latitude, "longitude": a.longitude},
            price={"is_free": a.is_free},
            source_name=a.source_name,
            source_url=a.website or a.source_url,
            accessibility_notes=a.accessibility_notes,
            indoor=a.indoor,
        )
        accessibility = analyze_osm_tags(
            a.osm_accessibility_tags,
            wheelchair=a.wheelchair,
            notes=a.accessibility_notes,
            source_name=a.source_name,
        )
        result.append(Candidate(event, a.indoor, a.indoor_basis, _secs(opens), _secs(closes), True, True,
                                visit_s=a.visit_minutes * 60, attraction=a, accessibility=accessibility))
    return result


def build_candidates(events: list[Event], req: PlanRequest, applied: Applied) -> list[Candidate]:
    filters = EventFilters(
        date_from=req.day,
        date_to=req.day,
        time_from=req.time_from,
        time_to=applied.time_to,
        max_price=req.budget,
        free_only=applied.free_only,
        types=req.types,
        audience=req.audience,
        q=req.q,
        accessible_only=req.accessible_only,
        city="Gdańsk",
    )
    excluded = set(req.exclude_event_ids)
    result = []
    for event, _days in search_events(events, filters):
        if str(event.id) in excluded or event.location.latitude is None or event.location.longitude is None:
            continue
        start_s, end_s, estimated, flexible = _event_slot(event, req.day)
        if start_s is None:
            continue  # bez godziny (ani godzin otwarcia) nie da się uczciwie ułożyć harmonogramu
        if schedule_precision(event) == "range" and not flexible:
            continue  # cykl bez podanych dni tygodnia — nie wiemy, czy odbywa się akurat tego dnia
        if is_online(event):
            continue  # plan dnia to wyjścia z domu — wydarzenia online są w /api/events
        indoor, basis = classify(event)
        if applied.indoor_only and indoor is not True:
            continue
        accessibility = analyze_notes(event.accessibility_notes, event.source_name)
        if (req.profile.wheelchair or req.accessible_only) and has_mobility_barrier(accessibility):
            continue  # źródło wprost potwierdza barierę (np. schody / bez windy / niedostępne dla wózków)
        result.append(Candidate(event, indoor, basis, start_s, end_s, estimated, flexible, accessibility=accessibility))
    return result


@dataclass
class Placed:
    candidate: Candidate
    start_s: int
    end_s: int
    route: dict[str, Any] | None


def _route(transit: TransitDay | None, a: tuple[float, float], b: tuple[float, float], depart_s: int,
           applied: Applied, req: PlanRequest, a_name: str, b_name: str) -> dict[str, Any] | None:
    opts = RouteOptions(max_transfers=applied.max_transfers, walk_speed=applied.walk_speed,
                        max_walk_m=applied.max_walk_m, wheelchair=req.mobility.wheelchair)
    travel_mode = (req.mobility.mode or "transit").strip().lower()
    if travel_mode not in ("transit", "walk", "bike", "car"):
        travel_mode = "transit"

    if travel_mode == "transit" and transit is not None:
        routed = plan_route(transit, a, b, depart_s, opts, a_name, b_name)
        if routed is not None:
            return routed

    # Bez ZTM albo wybrany pieszo/rower/auto: ORS (albo linia prosta)
    from app.services.ors_routing import resolve_route

    direct_mode = travel_mode if travel_mode in ("walk", "bike", "car") else "walk"
    geometry = resolve_route(
        a[0], a[1], b[0], b[1],
        mode=direct_mode,  # type: ignore[arg-type]
        walk_mps=opts.walk_mps if direct_mode == "walk" else None,
    )
    meters = int(geometry["meters"])
    minutes = int(geometry["minutes"])
    max_m = {"walk": 4000, "bike": 20000, "car": 80000}.get(direct_mode, 4000)
    if meters > max_m:
        return None
    arrive_s = depart_s + minutes * 60
    leg = {
        "type": direct_mode,
        "from": {"name": a_name, "lat": a[0], "lon": a[1]},
        "to": {"name": b_name, "lat": b[0], "lon": b[1]},
        "meters": meters,
        "minutes": minutes,
        "depart": hhmm(depart_s),
        "arrive": hhmm(arrive_s),
        "path": geometry["path"],
        "geometry_source": geometry.get("geometry_source", "straight"),
    }
    return {
        "depart": leg["depart"],
        "arrive": leg["arrive"],
        "depart_s": depart_s,
        "arrive_s": arrive_s,
        "duration_min": minutes,
        "transfers": 0,
        "walk_meters": meters if direct_mode == "walk" else 0,
        "lines": [],
        "modes": [],
        "legs": [leg],
        "travel_mode": direct_mode,
    }


def _try_place(c: Candidate, now_s: int, here: tuple[float, float], here_name: str, transit: TransitDay | None,
               req: PlanRequest, applied: Applied, end_limit_s: int, budget_left: float | None,
               forecast: DayForecast | None) -> Placed | None:
    price = _price(c.event)
    if budget_left is not None and price is not None and price > budget_left:
        return None
    target = (c.event.location.latitude, c.event.location.longitude)
    route = _route(transit, here, target, now_s, applied, req, here_name, c.event.location.name or c.event.title)
    if route is None:
        return None
    if applied.max_travel_min is not None and route["duration_min"] > applied.max_travel_min:
        return None
    ready = route["arrive_s"] + BUFFER_MIN * 60
    if c.flexible:
        opens = c.start_s or 0
        start = max(ready, opens)
        end = start + c.visit_s
        if c.end_s is not None and end > c.end_s:
            return None
    else:
        if c.start_s is None or ready > c.start_s:
            return None
        start, end = c.start_s, c.end_s or c.start_s
    if end > end_limit_s:
        return None
    if forecast and forecast.available and c.indoor is not True:
        if forecast.bad_weather_between(time(start // 3600 % 24, start % 3600 // 60), time(min(23, end // 3600), end % 3600 // 60)):
            return None  # plan B: przy deszczu lub śniegu tylko pod dachem
    return Placed(c, start, end, route)


def _score(p: Placed, now_s: int, req: PlanRequest) -> float:
    wait_min = max(0, p.start_s - p.route["arrive_s"]) / 60 if p.route else 0
    travel_min = p.route["duration_min"] if p.route else 0
    score = travel_min * 1.0 + wait_min * 0.5 + p.route.get("transfers", 0) * 8
    if str(p.candidate.event.id) in req.keep_event_ids:
        score -= 1000  # zachowaj punkty, które użytkownik chce zostawić
    if p.candidate.end_estimated:
        score += 5
    if p.candidate.indoor is None:
        score += 3
    event = p.candidate.event
    if req.audience and not event.audience:
        score += 60  # odbiorcy nieznani — najpierw wydarzenia jawnie dla tej grupy
    if req.types and event.specification.event_type not in req.types:
        score += 60
    if p.candidate.attraction:
        score += ATTRACTION_PENALTY
        if p.candidate.attraction.kind in GASTRO_KINDS:
            score += GASTRO_PENALTY
    kind = p.candidate.attraction.kind if p.candidate.attraction else None
    score += score_and_reasons(p.candidate.event, kind, req.profile, p.candidate.accessibility)[0]
    score += route_mode_bonus(p.route, req.profile)
    return score


def _pick(options: list[Placed], now_s: int, req: PlanRequest, next_fixed_s: int | None = None) -> Placed | None:
    """Najlepsza opcja; miejsce stałe tylko wtedy, gdy nie zabiera czasu najbliższemu wydarzeniu."""
    next_event = min((p.start_s for p in options if not p.candidate.attraction), default=None)
    if next_fixed_s is not None:
        next_event = next_fixed_s if next_event is None else min(next_event, next_fixed_s)
    allowed = [
        p for p in options
        if not p.candidate.attraction or next_event is None or p.end_s + BREAK_MIN * 60 <= next_event
    ] or [p for p in options if not p.candidate.attraction]
    return min(allowed, key=lambda p: (_score(p, now_s, req), p.start_s)) if allowed else None


def _fill_before_kept(kept: Placed, options: list[Placed], kept_ids: set[str], candidates: list[Candidate],
                      used: set[str], placed_count: int, transit: TransitDay | None, req: PlanRequest,
                      applied: Applied, end_limit_s: int, budget_left: float | None,
                      weather: DayForecast | None) -> Placed:
    """Wypełniacz przed najwcześniejszym zachowanym punktem albo sam ten punkt, gdy nic się nie mieści."""
    remaining_kept = [c for c in candidates if str(c.event.id) in kept_ids and str(c.event.id) not in used]
    if placed_count + len(remaining_kept) >= applied.max_items:
        return kept  # brak wolnych miejsc — wypełniacz wypchnąłby zachowany punkt
    kept_cost = sum(_price(c.event) or 0 for c in remaining_kept)
    fillers = []
    for p in options:
        if str(p.candidate.event.id) in kept_ids or p.end_s + BREAK_MIN * 60 > kept.start_s:
            continue
        if budget_left is not None and (_price(p.candidate.event) or 0) + kept_cost > budget_left:
            continue
        loc = p.candidate.event.location
        after = _try_place(kept.candidate, p.end_s + BREAK_MIN * 60, (loc.latitude, loc.longitude),
                           loc.name or p.candidate.event.title, transit, req, applied, end_limit_s, None, weather)
        if after is not None and after.start_s <= kept.start_s:
            fillers.append(p)
    return _pick(fillers, kept.route["depart_s"] if kept.route else kept.start_s, req, kept.start_s) or kept


def plan_day(events: list[Event], req: PlanRequest, transit: TransitDay | None,
             forecast: DayForecast | None, attractions: list[Attraction] | None = None) -> dict[str, Any]:
    applied = apply_modifiers(req)
    weather = forecast if (forecast and req.weather_aware) else None
    candidates = build_candidates(events, req, applied)
    if attractions:
        candidates += attraction_candidates(attractions, req, applied)
    end_limit = _secs(applied.time_to)
    now = _secs(req.time_from)
    here, here_name = req.start, req.start_name
    budget_left = req.budget
    placed: list[Placed] = []
    used: set[str] = set()
    kept_ids = {str(i) for i in req.keep_event_ids}

    while len(placed) < applied.max_items:
        gastro_count = sum(1 for p in placed if p.candidate.attraction and p.candidate.attraction.kind in GASTRO_KINDS)
        options = []
        for c in candidates:
            if str(c.event.id) in used:
                continue
            if (
                gastro_count >= 1
                and c.attraction is not None
                and c.attraction.kind in GASTRO_KINDS
                and str(c.event.id) not in kept_ids
            ):
                continue  # najwyżej jedna kawiarnia / restauracja w automatycznym planie dnia
            p = _try_place(c, now, here, here_name, transit, req, applied, end_limit, budget_left, weather)
            if p:
                options.append(p)
        if not options:
            break
        kept_options = [p for p in options if str(p.candidate.event.id) in kept_ids]
        if kept_options:
            # Punkt zachowany przez użytkownika: przed nim tylko to, co zdąży się skończyć i dojechać
            best = _fill_before_kept(min(kept_options, key=lambda p: p.start_s), options, kept_ids, candidates,
                                     used, len(placed), transit, req, applied, end_limit, budget_left, weather)
        else:
            best = _pick(options, now, req)
        if best.route and not best.candidate.flexible and best.start_s - best.route["arrive_s"] > BREAK_MIN * 60:
            # Długie czekanie na miejscu -> wyjdź później (przerwa w punkcie wyjścia, nie na przystanku)
            later = max(now, best.start_s - BUFFER_MIN * 60 - (best.route["duration_min"] + 15) * 60)
            target = (best.candidate.event.location.latitude, best.candidate.event.location.longitude)
            rerouted = _route(transit, here, target, later, applied, req, here_name,
                              best.candidate.event.location.name or best.candidate.event.title)
            if rerouted and rerouted["arrive_s"] + BUFFER_MIN * 60 <= best.start_s:
                best.route = rerouted
        placed.append(best)
        used.add(str(best.candidate.event.id))
        price = _price(best.candidate.event)
        if budget_left is not None and price is not None:
            budget_left -= price
        now = best.end_s
        here = (best.candidate.event.location.latitude, best.candidate.event.location.longitude)
        here_name = best.candidate.event.location.name or best.candidate.event.title

    items: list[dict[str, Any]] = []
    warnings: list[str] = []
    prev_end = _secs(req.time_from)
    for p in placed:
        route = p.route or {}
        if route.get("depart_s", prev_end) - prev_end >= BREAK_MIN * 60:
            items.append({"kind": "break", "start": hhmm(prev_end), "end": hhmm(route["depart_s"]),
                          "minutes": (route["depart_s"] - prev_end) // 60})
        if route.get("legs"):
            items.append({"kind": "travel", "depart": route["depart"], "arrive": route["arrive"],
                          "duration_min": route["duration_min"], "transfers": route["transfers"],
                          "lines": route["lines"], "legs": route["legs"]})
        gap_start = route.get("arrive_s", prev_end)
        if p.start_s - gap_start >= BREAK_MIN * 60:
            items.append({"kind": "break", "start": hhmm(gap_start), "end": hhmm(p.start_s),
                          "minutes": (p.start_s - gap_start) // 60})
        alternatives = _alternatives(p, candidates, used, weather)
        entry = {
            "kind": "attraction" if p.candidate.attraction else "event",
            "start": hhmm(p.start_s),
            "end": hhmm(p.end_s),
            "end_time_estimated": p.candidate.end_estimated,
            "indoor": p.candidate.indoor,
            "indoor_basis": p.candidate.indoor_basis,
            "alternatives": alternatives,
            "match_reasons": score_and_reasons(
                p.candidate.event,
                p.candidate.attraction.kind if p.candidate.attraction else None,
                req.profile,
                p.candidate.accessibility,
            )[1] + _fixed_reasons(p.candidate),
        }
        if p.candidate.attraction:
            a = p.candidate.attraction
            reservation = analyze_attraction_reservation(a)
            entry["attraction"] = {**a.model_dump(mode="json"),
                                   "accessibility": p.candidate.accessibility,
                                   "reservation": reservation,
                                   "open_today": format_ranges(hours_on(a.opening_hours_raw, req.day) or [])}
            warnings.append(f"„{a.name}”: czas wizyty szacowany ({a.visit_minutes} min); godziny otwarcia "
                            f"z OpenStreetMap — sprawdź na stronie miejsca")
            if a.is_free is None:
                warnings.append(f"„{a.name}”: OpenStreetMap nie podaje, czy wstęp jest płatny")
            if reservation["status"] in ("required", "recommended"):
                warnings.append(f"„{a.name}”: {reservation['message']}")
        else:
            reservation = analyze_event_reservation(p.candidate.event)
            entry["event"] = {**p.candidate.event.model_dump(mode="json"),
                              "accessibility": p.candidate.accessibility,
                              "reservation": reservation}
            if reservation["status"] in ("required", "tickets", "recommended"):
                warnings.append(f"„{p.candidate.event.title}”: {reservation['message']}")
        items.append(entry)
        if p.candidate.attraction:
            pass  # ostrzeżenia dla miejsc dodane wyżej
        elif p.candidate.flexible:
            warnings.append(f"„{p.candidate.event.title}”: wystawa — źródło podaje zakres dat; "
                            f"czas wizyty szacowany, sprawdź dni otwarcia pod linkiem")
        elif p.candidate.end_estimated:
            warnings.append(f"„{p.candidate.event.title}”: godzina końca szacowana — źródło jej nie podaje")
        prev_end = p.end_s

    known_cost = sum(_price(p.candidate.event) or 0 for p in placed)
    unknown_cost = sum(1 for p in placed if _price(p.candidate.event) is None)
    if unknown_cost:
        warnings.append(f"{unknown_cost} punkt(y) bez ceny w źródle — sprawdź pod linkiem")
    if req.weather_aware and (not forecast or not forecast.available):
        warnings.append("Brak prognozy pogody — plan B (deszcz, śnieg) nieaktywny")
    titles_by_id = {str(e.id): e.title for e in events} | {str(c.event.id): c.event.title for c in candidates}
    for kept_id in req.keep_event_ids:
        if str(kept_id) not in used:
            warnings.append(f"Nie zmieściło się w planie: {titles_by_id.get(str(kept_id), 'brak danych')}")
    if not placed:
        warnings.append("Nie znaleziono wydarzeń pasujących do kryteriów — spróbuj szerszego okna godzin lub budżetu")
    warnings.extend(req.profile.notes)
    if any((_price(p.candidate.event) or 0) > 0 or _price(p.candidate.event) is None for p in placed):
        if note := discount_note(req.profile):
            warnings.append(note)
    if req.profile.wheelchair and any(not p.candidate.event.accessibility_notes for p in placed):
        warnings.append("Profil: wózek — przy części punktów źródło nie opisuje dostępności, sprawdź pod linkiem")

    return {
        "date": req.day.isoformat(),
        "start": {"name": req.start_name, "lat": req.start[0], "lon": req.start[1]},
        "time_from": f"{req.time_from:%H:%M}",
        "items": items,
        "totals": {
            "events": len(placed),
            "known_cost": known_cost,
            "unknown_cost_items": unknown_cost,
            "travel_min": sum((p.route or {}).get("duration_min", 0) for p in placed),
            "transfers": sum((p.route or {}).get("transfers", 0) for p in placed),
        },
        "applied": applied.to_dict(),
        "modifiers": req.modifiers,
        "weather": forecast.to_dict() if forecast else None,
        "warnings": warnings,
        "summary": _summary(req, placed),
        "applied_profile": req.profile.applied(),
    }


def _alternatives(p: Placed, candidates: list[Candidate], used: set[str], weather: DayForecast | None,
                  limit: int = 2) -> list[dict[str, Any]]:
    """Zamienniki na wypadek, gdyby punkt odpadł: podobny czas, blisko, przy deszczu pod dachem."""
    here = (p.candidate.event.location.latitude, p.candidate.event.location.longitude)
    scored = []
    for c in candidates:
        if str(c.event.id) in used or c.start_s is None:
            continue
        if abs(c.start_s - p.start_s) > 90 * 60 and not c.flexible:
            continue
        if weather and weather.available and c.indoor is not True:
            continue
        meters = walk_meters(*here, c.event.location.latitude, c.event.location.longitude)
        scored.append((meters, c))
    scored.sort(key=lambda item: item[0])
    return [
        {"id": str(c.event.id), "kind": "attraction" if c.attraction else "event", "title": c.event.title,
         "start": hhmm(c.start_s), "place": c.event.location.name, "distance_m": meters, "indoor": c.indoor}
        for meters, c in scored[:limit]
    ]


def _summary(req: PlanRequest, placed: list[Placed]) -> str:
    if not placed:
        return "Nie udało się ułożyć planu dla podanych kryteriów."
    if req.profile.simple_language:
        # Prosty język: krótkie zdania, jedno na punkt
        lines = [f"{hhmm(p.start_s)} — {p.candidate.event.title}." for p in placed]
        return f"Twój plan na {req.day:%d.%m}. " + " ".join(lines)
    parts = []
    vehicle = {"tram": "tramwajem", "bus": "autobusem"}
    for p in placed:
        route = p.route or {}
        if route.get("lines"):
            modes = {m for m in route.get("modes", []) if m}
            word = vehicle[modes.pop()] if len(modes) == 1 and next(iter(modes)) in vehicle else "linią"
            how = f"{word} {', '.join(route['lines'])}"
        else:
            travel = (route.get("travel_mode") or "").strip().lower()
            how = {"bike": "rowerem", "car": "samochodem", "walk": "pieszo"}.get(travel, "pieszo")
            sole = (route.get("legs") or [{}])[0]
            if travel not in ("bike", "car", "walk") and sole.get("type") in ("bike", "car", "walk"):
                how = {"bike": "rowerem", "car": "samochodem", "walk": "pieszo"}[sole["type"]]
        parts.append(f"o {hhmm(p.start_s)} „{p.candidate.event.title}” ({how})")
    return f"Plan na {req.day:%d.%m}: " + "; ".join(parts) + "."


def _fixed_reasons(c: Candidate) -> list[str]:
    """Powody niezależne od profilu, ze źródła: wstęp wolny, dostępność wg OSM."""
    reasons = []
    if c.event.price.is_free:
        reasons.append("wstęp wolny")
    if c.attraction and c.attraction.wheelchair in ("yes", "limited"):
        reasons.append("dostępne dla wózków")
    return reasons


def parse_hhmm(value: str | time | None, default: time) -> time:
    if value is None:
        return default
    if isinstance(value, time):
        return value
    return datetime.strptime(value, "%H:%M").time()


def default_day_window(now: datetime) -> tuple[time, time]:
    start = (now + timedelta(minutes=15)).time().replace(second=0, microsecond=0)
    return start, time(22, 0)
