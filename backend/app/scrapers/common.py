"""Wspólne narzędzia dla scraperów wydarzeń.

Zasada nadrzędna: parsery zwracają ``None``, gdy czegoś nie da się jednoznacznie
odczytać ze źródła. Żadnych wartości domyślnych "na oko" (północ, 0 zł, bieżący rok).
"""

from __future__ import annotations

import asyncio
import re
import time as _time
from datetime import date, datetime, time
from urllib.parse import quote, urljoin, urlparse, urlunparse
from zoneinfo import ZoneInfo

import httpx
from pydantic import HttpUrl, TypeAdapter, ValidationError

WARSAW = ZoneInfo("Europe/Warsaw")

USER_AGENT = (
    "GdanskNaDzis-Scraper/0.1 (hackathon BEST Coding Marathon; "
    "+https://github.com/tamtaramtam/BCM-hackaton-projekt)"
)

# Mianownik i dopełniacz, bez polskich znaków też (część stron ich nie ma).
_MONTHS = {
    1: ("styczeń", "stycznia", "styczen", "sty"),
    2: ("luty", "lutego", "lut"),
    3: ("marzec", "marca", "mar"),
    4: ("kwiecień", "kwietnia", "kwiecien", "kwi"),
    5: ("maj", "maja"),
    6: ("czerwiec", "czerwca", "cze"),
    7: ("lipiec", "lipca", "lip"),
    8: ("sierpień", "sierpnia", "sierpien", "sie"),
    9: ("wrzesień", "września", "wrzesien", "wrzesnia", "wrz"),
    10: ("październik", "października", "pazdziernik", "pazdziernika", "paź", "paz"),
    11: ("listopad", "listopada", "lis"),
    12: ("grudzień", "grudnia", "grudzien", "gru"),
}
MONTH_BY_NAME: dict[str, int] = {name: num for num, names in _MONTHS.items() for name in names}


_HTTP_URL = TypeAdapter(HttpUrl)


def normalize_image_url(value: str | None, base_url: str | None = None) -> str | None:
    """Normalizuje i waliduje URL obrazka ze źródła; odrzuca placeholdery data:/svg itp."""
    text = clean_text(value)
    if not text:
        return None
    lowered = text.lower()
    if lowered.startswith(("data:", "javascript:", "blob:", "#")):
        return None
    candidate = urljoin(base_url, text) if base_url else text
    parsed = urlparse(candidate)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return None
    if " " in parsed.path:
        parsed = parsed._replace(path=quote(parsed.path, safe="/:@!$&'()*+,;=-._~%"))
        candidate = urlunparse(parsed)
    try:
        return str(_HTTP_URL.validate_python(candidate))
    except ValidationError:
        return None


def clean_text(value: str | None) -> str | None:
    """Zwija białe znaki; pusty napis -> None."""
    if value is None:
        return None
    text = re.sub(r"\s+", " ", value.replace("\xa0", " ")).strip()
    return text or None


def month_from_name(name: str | None) -> int | None:
    if not name:
        return None
    return MONTH_BY_NAME.get(name.strip().lower().rstrip("."))


_TIME_RE = re.compile(r"\b([01]?\d|2[0-3])[:.]([0-5]\d)\b")


def parse_times(text: str | None) -> tuple[time | None, time | None]:
    """'18:00-20:00' -> (18:00, 20:00); 'godz. 17:00' -> (17:00, None); brak -> (None, None)."""
    if not text:
        return None, None
    found = [time(int(h), int(m)) for h, m in _TIME_RE.findall(text)]
    if not found:
        return None, None
    return found[0], (found[1] if len(found) > 1 else None)


def time_after_godz(text: str | None) -> time | None:
    """Godzina tylko z jawnego zapisu 'godz. HH:MM' (np. w tytułach Trójmiasto.pl)."""
    if not text:
        return None
    times = times_after_godz(text)
    return times[0] if times else None


def times_after_godz(text: str | None) -> list[time]:
    """'godz. 17:00, 20:00' -> [17:00, 20:00] (kilka seansów/spektakli tego dnia)."""
    if not text:
        return []
    match = re.search(r"godz\.?\s*((?:(?:[01]?\d|2[0-3])[:.][0-5]\d(?:\s*,\s*|\s+i\s+)?)+)", text)
    if not match:
        return []
    return [time(int(h), int(m)) for h, m in _TIME_RE.findall(match.group(1))]


def parse_short_date(text: str | None) -> date | None:
    """'05.12.26' / '05.12.2026' -> date. Bez roku -> None."""
    if not text:
        return None
    match = re.search(r"\b(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})\b", text)
    if not match:
        return None
    day, month, year = (int(g) for g in match.groups())
    if year < 100:
        year += 2000
    try:
        return date(year, month, day)
    except ValueError:
        return None


_WEEKDAY_SINGULAR = {
    "poniedziałek": 0, "wtorek": 1, "środę": 2, "środa": 2, "czwartek": 3,
    "piątek": 4, "sobotę": 5, "sobota": 5, "niedzielę": 6, "niedziela": 6,
}
_WEEKDAY_PLURAL = {
    "poniedziałki": 0, "wtorki": 1, "środy": 2, "czwartki": 3, "piątki": 4, "soboty": 5, "niedziele": 6,
}


def recurring_weekdays(hours_text: str | None, *texts: str | None) -> list[int]:
    """Dni tygodnia cyklu (0 = poniedziałek) — tylko z jawnego zapisu w źródle.

    - pole godziny zaczynające się od dni: "środy 15:30", "wtorki i czwartki 17:00"
    - tekst: "każdy poniedziałek", "w każdą środę"
    Nie łapie "wybrane piątki" ani "każdy pierwszy wtorek miesiąca" (to nie co tydzień).
    """
    found: set[int] = set()
    if hours_text:
        lead = re.match(r"^\s*([^\d]+?)\s*\d", hours_text)
        if lead:
            for word in re.findall(r"\w+", lead.group(1).lower()):
                if word in _WEEKDAY_PLURAL:
                    found.add(_WEEKDAY_PLURAL[word])
    pattern = re.compile(r"\bkażd[yąa]\s+(" + "|".join(_WEEKDAY_SINGULAR) + r")\b", re.I)
    for text in texts:
        for match in pattern.finditer(text or ""):
            found.add(_WEEKDAY_SINGULAR[match.group(1).lower()])
    return sorted(found)


def parse_short_dates(text: str | None) -> list[date]:
    """Wszystkie daty 'dd.mm.yyyy' z tekstu, np. '04.12.2026 - 24.01.2027' -> [2026-12-04, 2027-01-24]."""
    if not text:
        return []
    result = []
    for day, month, year in re.findall(r"\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b", text):
        try:
            result.append(date(int(year), int(month), int(day)))
        except ValueError:
            continue
    return result


def split_iso_datetime(value: str | None) -> tuple[date | None, time | None]:
    """ISO ze strefą -> (data, godzina) w czasie warszawskim.

    Wiele źródeł zapisuje "tylko dzień" jako północ (UTC albo lokalnie).
    Wtedy godzina jest nieznana -> None, a data to dzień z zapisu.
    """
    if not value:
        return None, None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None, None
    if parsed.tzinfo is None:
        local = parsed
    else:
        if parsed.utcoffset() is not None and parsed.time() == time(0, 0):
            # północ w strefie zapisu = sam dzień
            return parsed.date(), None
        local = parsed.astimezone(WARSAW)
    if local.time() == time(0, 0):
        return local.date(), None
    return local.date(), local.time().replace(second=0, microsecond=0)


_FREE_RE = re.compile(r"\b(bezpłatn\w*|bezplatn\w*|wstęp wolny|wstep wolny|wolny|darmow\w*)\b", re.I)
_AMOUNT_RE = re.compile(
    r"(\d+(?:[.,]\d{1,2})?)\s*(?:(?:zł|zl)\s*)?(?:[/–—-]\s*(\d+(?:[.,]\d{1,2})?)\s*)?(?:zł|zl|pln)", re.I
)


def parse_price_text(text: str | None) -> dict[str, object]:
    """Tekst ceny ze źródła -> pola EventPrice. Zawsze zachowuje oryginał w ``note``.

    'bezpłatny, zapisy' -> is_free=True; 'bilety 10 zł' -> 10; '80/100 zł' -> 80..100.
    Wszystko inne -> tylko note (brak kwoty = brak danych).
    """
    note = clean_text(text)
    result: dict[str, object] = {"note": note}
    if not note:
        return result
    amounts: list[float] = []
    for low, high in _AMOUNT_RE.findall(note):
        amounts.append(float(low.replace(",", ".")))
        if high:
            amounts.append(float(high.replace(",", ".")))
    if amounts:
        result["amount_min"] = min(amounts)
        result["amount_max"] = max(amounts)
        # "0–15 zł" = część wejściówek darmowa -> nie przesądzamy "płatne"
        result["is_free"] = False if min(amounts) > 0 else None
    elif _FREE_RE.search(note):
        result["is_free"] = True
    return result


def infer_years(
    day_months: list[tuple[int, int]], listing_year: int, listing_month: int
) -> list[date] | None:
    """Daty bez roku z listingu miesiąca (np. GAK ?msc=12-2026) -> pełne daty.

    Daty na karcie są chronologiczne i karta jest pokazana w danym miesiącu,
    więc któraś data (albo zakres) obejmuje ``listing_month``. Kotwiczymy rok na
    pierwszej dacie i przesuwamy rok przy każdym "cofnięciu" miesiąca.
    Gdy nie da się tego potwierdzić -> None (brak danych, a nie zgadywanie).
    """
    if not day_months:
        return None
    first_month = day_months[0][1]
    start_year = listing_year if first_month <= listing_month else listing_year - 1
    result: list[date] = []
    year = start_year
    prev_month = None
    for day, month in day_months:
        if prev_month is not None and month < prev_month:
            year += 1
        prev_month = month
        try:
            result.append(date(year, month, day))
        except ValueError:
            return None
    first_of_month = date(listing_year, listing_month, 1)
    next_month = date(listing_year + (listing_month == 12), listing_month % 12 + 1, 1)
    if result[0] >= next_month or result[-1] < first_of_month:
        return None
    return result


class PoliteClient:
    """httpx.AsyncClient z UA projektu, retry i odstępem między żądaniami do jednej domeny."""

    def __init__(self, delay_seconds: float = 0.7, timeout: float = 25.0, retries: int = 2) -> None:
        self.delay_seconds = delay_seconds
        self.retries = retries
        self._last_request: dict[str, float] = {}
        self._client = httpx.AsyncClient(
            follow_redirects=True,
            timeout=timeout,
            headers={"User-Agent": USER_AGENT, "Accept-Language": "pl,en;q=0.8"},
        )
        self.request_count = 0

    async def __aenter__(self) -> "PoliteClient":
        return self

    async def __aexit__(self, *exc: object) -> None:
        await self._client.aclose()

    async def get(self, url: str, **kwargs: object) -> httpx.Response:
        host = urlparse(url).netloc
        last_error: Exception | None = None
        for attempt in range(self.retries + 1):
            wait = self._last_request.get(host, 0) + self.delay_seconds - _time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            self._last_request[host] = _time.monotonic()
            self.request_count += 1
            try:
                response = await self._client.get(url, **kwargs)  # type: ignore[arg-type]
                if response.status_code >= 500 and attempt < self.retries:
                    last_error = httpx.HTTPStatusError(
                        f"HTTP {response.status_code}", request=response.request, response=response
                    )
                    await asyncio.sleep(1.5 * (attempt + 1))
                    continue
                response.raise_for_status()
                return response
            except (httpx.TransportError, httpx.TimeoutException) as exc:
                last_error = exc
                await asyncio.sleep(1.5 * (attempt + 1))
        assert last_error is not None
        raise last_error
