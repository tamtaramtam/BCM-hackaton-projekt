"""Podgląd struktury danych ze scraperów — bez zapisu do bazy.

    cd backend
    python -m app.scrapers.preview                    # wszystkie źródła
    python -m app.scrapers.preview --source gak --limit 5
    python -m pytest -m live -s                       # to samo jako test

Wypisuje dla każdego źródła:
1. ile pól jest wypełnionych (np. ``price.amount_min  12/41``),
2. jeden pełny przykładowy rekord (tak jak trafi do bazy) + surowy rekord ze źródła.

Pełny wynik zapisuje lokalnie w ``backend/scrape_output/`` (folder jest w .gitignore).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

from app.scrapers.event_scraper import EventScraper, ScrapedEvent
from app.scrapers.registry import list_scrapers

OUTPUT_DIR = Path(__file__).resolve().parents[2] / "scrape_output"
RAW_PREVIEW_CHARS = 1500


def event_scrapers() -> dict[str, EventScraper]:
    return {s.id: s for s in list_scrapers() if isinstance(s, EventScraper)}


def _is_filled(value: Any) -> bool:
    return value not in (None, "", [], {})


def field_coverage(records: list[dict[str, Any]]) -> dict[str, int]:
    """Ścieżka pola -> w ilu rekordach jest wypełnione (pomija ``raw``)."""
    counts: dict[str, int] = {}

    def walk(value: Any, path: str) -> None:
        if isinstance(value, dict):
            for key, child in value.items():
                walk(child, f"{path}.{key}" if path else key)
            return
        counts.setdefault(path, 0)
        if _is_filled(value):
            counts[path] += 1

    for record in records:
        walk({k: v for k, v in record.items() if k != "raw"}, "")
    return counts


def print_report(source_id: str, events: list[ScrapedEvent], logs: list[str], saved_to: Path) -> None:
    records = [e.model_dump(mode="json") for e in events]
    total = len(records)
    print(f"\n{'=' * 78}\n{source_id}: {total} wydarzeń   (plik: {saved_to})\n{'=' * 78}")
    for line in logs:
        print(f"  log: {line}")
    if not records:
        return

    print("\nWypełnienie pól (puste = brak danych w źródle):")
    for path, filled in field_coverage(records).items():
        bar = "#" * round(20 * filled / total)
        print(f"  {path:<36} {filled:>4}/{total:<4} {bar}")

    example = max(records, key=lambda r: sum(field_coverage([r]).values()))
    raw = example.pop("raw", None)
    print("\nPrzykładowy rekord (najpełniejszy):")
    print(json.dumps(example, ensure_ascii=False, indent=2))
    if raw is not None:
        raw_text = json.dumps(raw, ensure_ascii=False, indent=2)
        suffix = "\n  ... (ucięte, całość w pliku)" if len(raw_text) > RAW_PREVIEW_CHARS else ""
        print("\nSurowe dane ze źródła (raw):")
        print(raw_text[:RAW_PREVIEW_CHARS] + suffix)


async def preview_source(source_id: str, limit: int | None = None) -> tuple[list[ScrapedEvent], Path]:
    scraper = event_scrapers()[source_id]
    params = {"limit": limit} if limit else {}
    events, logs = await scraper.collect(params)

    OUTPUT_DIR.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    path = OUTPUT_DIR / f"{source_id}_{stamp}.json"
    payload = {
        "source_id": source_id,
        "source_name": scraper.source_name,
        "scraped_at": datetime.now().isoformat(timespec="seconds"),
        "count": len(events),
        "logs": logs,
        "events": [e.model_dump(mode="json") for e in events],
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print_report(source_id, events, logs, path)
    return events, path


async def run(sources: list[str], limit: int | None) -> None:
    for source_id in sources:
        try:
            await preview_source(source_id, limit)
        except Exception as exc:  # noqa: BLE001 - jedno źródło nie blokuje reszty
            print(f"\n{source_id}: BŁĄD {exc!r}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    parser = argparse.ArgumentParser(description="Podgląd struktury danych ze scraperów")
    parser.add_argument("--source", default="all", choices=["all", *event_scrapers().keys()])
    parser.add_argument("--limit", type=int, default=None, help="maks. liczba wydarzeń na źródło")
    args = parser.parse_args()
    sources = list(event_scrapers()) if args.source == "all" else [args.source]
    asyncio.run(run(sources, args.limit))


if __name__ == "__main__":
    main()
