"""Uruchamianie scraperów z linii poleceń (lokalnie i w GitHub Actions).

    cd backend
    python -m app.scrapers.cli --source gbt              # podgląd (bez zapisu)
    python -m app.scrapers.cli --source all --save       # wszystkie źródła -> Supabase
    python -m app.scrapers.cli --source gak --json out.json --limit 5
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

from app.scrapers.event_scraper import EventScraper
from app.scrapers.registry import list_scrapers


def event_scrapers() -> dict[str, EventScraper]:
    return {s.id: s for s in list_scrapers() if isinstance(s, EventScraper)}


async def run(source: str, save: bool, limit: int | None, json_path: str | None) -> int:
    scrapers = event_scrapers()
    selected = list(scrapers.values()) if source == "all" else [scrapers[source]]
    exit_code = 0
    dump: dict[str, list[dict]] = {}

    for scraper in selected:
        params: dict = {}
        if limit:
            params["limit"] = limit
        if save and scraper.save_allowed:
            params["save"] = True
            from app.config import get_settings

            params["admin_token"] = get_settings().admin_token
        elif save:
            print(f"[{scraper.id}] pomijam zapis: {scraper.save_blocked_reason}")

        result = await scraper.run(params)
        print(f"\n=== {scraper.id}: ok={result.ok}, wydarzeń={result.item_count}")
        for line in result.logs:
            print(f"  {line}")
        print(f"  brakujące pola: {result.meta.get('missing')}")
        if not result.ok or (save and result.meta.get("save", {}).get("saved") is False and scraper.save_allowed):
            exit_code = 1
        dump[scraper.id] = [item.data for item in result.items]

    if json_path:
        Path(json_path).write_text(json.dumps(dump, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\nZapisano JSON: {json_path}")
    return exit_code


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    parser = argparse.ArgumentParser(description="Scrapery wydarzeń — Gdańsk na dziś")
    parser.add_argument("--source", default="all", choices=["all", *event_scrapers().keys()])
    parser.add_argument("--save", action="store_true", help="zapisz do Supabase (service role)")
    parser.add_argument("--limit", type=int, default=None, help="maks. liczba wydarzeń na źródło")
    parser.add_argument("--json", dest="json_path", default=None, help="zapisz wynik do pliku JSON")
    args = parser.parse_args()
    sys.exit(asyncio.run(run(args.source, args.save, args.limit, args.json_path)))


if __name__ == "__main__":
    main()
