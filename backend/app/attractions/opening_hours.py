"""Parser najczęstszej składni ``opening_hours`` z OpenStreetMap.

Obsługujemy:
- dni i ich listy: ``Mo-Fr``, ``Mo, We-Fr``, ``Sa,Su`` (``PH`` = święta pomijamy),
- kilka przedziałów: ``10:00-13:00,14:00-18:00``, ``off`` / ``closed``, ``24/7``,
- reguły po ``;`` (a także po ``,`` po godzinie: ``Mo-Fr 10:00-21:00, Sa 10:00-15:00``),
- sezony: ``May-Sep Mo-Su 10:00-20:00`` / ``Sep-Jun: ...``,
- konkretne daty zamknięcia: ``Jan 01,Dec 23-26 off``.
Późniejsza reguła nadpisuje wcześniejsze (jak w specyfikacji OSM).

Wszystko inne (komentarze w cudzysłowie, tygodnie, wschód słońca…) -> ``None`` = godziny nieznane.
Lepiej "brak danych" niż zgadywanie.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, time

DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
_D = "(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)"
_M = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)"
_DAY_SELECTOR = re.compile(rf"^({_D}(?:-{_D})?(?:\s*,\s*{_D}(?:-{_D})?)*)\s*(.*)$")
_MONTH_RANGE = re.compile(rf"^({_M})(?:-({_M}))?:?\s+(.*)$")
_DATE_LIST = re.compile(rf"^((?:{_M}\s*\d{{1,2}}(?:-\d{{1,2}})?\s*,?\s*)+)\s+(off|closed)$")
_TIME_RANGE = re.compile(r"^([01]?\d|2[0-4]):([0-5]\d)-([01]?\d|2[0-4]):([0-5]\d)$")

Ranges = list[tuple[time, time]]


@dataclass
class Rule:
    months: set[int] | None  # 1..12, None = cały rok
    days: set[int] | None  # 0..6, None = każdy dzień
    dates: set[tuple[int, int]] | None  # (miesiąc, dzień) — konkretne daty
    ranges: Ranges  # pusta lista = zamknięte


def _to_time(hour: str, minute: str) -> time:
    h, m = int(hour), int(minute)
    return time(23, 59) if h >= 24 else time(h, m)


def _span(items: list[str], start: str, end: str | None) -> list[int]:
    a = items.index(start)
    b = items.index(end) if end else a
    return list(range(a, b + 1)) if a <= b else [*range(a, len(items)), *range(0, b + 1)]


def _parse_days(selector: str) -> set[int]:
    days: set[int] = set()
    for token in re.split(r"\s*,\s*", selector):
        if token == "PH":
            continue
        start, _, end = token.partition("-")
        days.update(_span(DAYS, start, end or None))
    return days


def _parse_ranges(text: str) -> Ranges | None:
    text = re.sub(r"\s+open$", "", text.strip())
    if text in ("off", "closed"):
        return []
    ranges = []
    for part in text.replace(" ", "").split(","):
        match = _TIME_RANGE.match(part)
        if not match:
            return None
        opens, closes = _to_time(match.group(1), match.group(2)), _to_time(match.group(3), match.group(4))
        ranges.append((opens, closes if closes > opens else time(23, 59)))
    return ranges


def _parse_rule(rule: str) -> Rule | None:
    if rule == "24/7":
        return Rule(None, None, None, [(time(0, 0), time(23, 59))])
    if match := _DATE_LIST.match(rule):
        dates = set()
        for month, first, last in re.findall(rf"({_M})\s*(\d{{1,2}})(?:-(\d{{1,2}}))?", match.group(1)):
            for day in range(int(first), int(last or first) + 1):
                dates.add((MONTHS.index(month) + 1, day))
        return Rule(None, None, dates, [])
    months = None
    if match := _MONTH_RANGE.match(rule):
        months = {m + 1 for m in _span(MONTHS, match.group(1), match.group(2))}
        rule = match.group(3)
    days = None
    if match := _DAY_SELECTOR.match(rule):
        if match.group(1).strip() == "PH":
            return Rule(set(), set(), None, [])  # tylko święta — reguła bez wpływu na zwykłe dni
        days, rule = _parse_days(match.group(1)), match.group(2)
    ranges = _parse_ranges(rule)
    if ranges is None:
        return None
    return Rule(months, days, None, ranges)


def parse_rules(raw: str | None) -> list[Rule] | None:
    if not raw or not raw.strip() or '"' in raw:
        return None
    rules = []
    for chunk in raw.strip().rstrip(";").split(";"):
        # "Mo-Fr 10:00-21:00, Sa 10:00-15:00" — przecinek po godzinie rozdziela reguły
        for part in re.split(rf"(?<=\d:\d\d),\s*(?={_D}\b|{_M}\b)", chunk.strip()):
            if not part.strip():
                continue
            rule = _parse_rule(part.strip())
            if rule is None:
                return None
            rules.append(rule)
    return rules or None


def hours_on(raw: str | None, day: date) -> Ranges | None:
    """Przedziały otwarcia w danym dniu; [] = zamknięte; None = godziny nieznane."""
    rules = parse_rules(raw)
    if rules is None:
        return None
    result: Ranges | None = None
    for rule in rules:
        if rule.dates is not None:
            if (day.month, day.day) in rule.dates:
                result = []
            continue
        if rule.months is not None and day.month not in rule.months:
            continue
        if rule.days is not None and day.weekday() not in rule.days:
            continue
        result = rule.ranges
    return result if result is not None else []  # dzień nieobjęty żadną regułą = zamknięte


def is_parseable(raw: str | None) -> bool:
    return parse_rules(raw) is not None


def format_ranges(ranges: Ranges) -> list[str]:
    return [f"{a:%H:%M}–{b:%H:%M}" for a, b in ranges]
