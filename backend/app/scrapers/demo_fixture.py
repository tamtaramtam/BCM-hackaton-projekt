from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

from app.scrapers.base import BaseScraper, ScraperItem

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "sample_events.html"


class DemoFixtureScraper(BaseScraper):
    id = "demo_fixture"
    name = "Demo: lokalny HTML"
    description = (
        "Parsuje lokalny plik fixtures/sample_events.html — działa offline, "
        "dobry do testu pipeline'u bez prawdziwego źródła."
    )

    async def run(self, params: dict[str, Any] | None = None) -> Any:
        started = self._started()
        logs: list[str] = []
        items: list[ScraperItem] = []

        if not FIXTURE_PATH.exists():
            return self._finish(
                started_at=started,
                items=[],
                logs=[f"Brak pliku: {FIXTURE_PATH}"],
                ok=False,
                error="Fixture nie istnieje",
            )

        html = FIXTURE_PATH.read_text(encoding="utf-8")
        logs.append(f"Wczytano fixture ({len(html)} znaków)")
        soup = BeautifulSoup(html, "html.parser")

        for card in soup.select(".event-card"):
            title_el = card.select_one(".title")
            date_el = card.select_one(".date")
            place_el = card.select_one(".place")
            price_el = card.select_one(".price")
            link_el = card.select_one("a.source")
            type_el = card.select_one(".type")

            title = title_el.get_text(strip=True) if title_el else None
            source_url = link_el["href"] if link_el and link_el.has_attr("href") else None
            items.append(
                ScraperItem(
                    title=title,
                    source_url=source_url,
                    data={
                        "start_date": date_el.get_text(strip=True) if date_el else None,
                        "location": place_el.get_text(strip=True) if place_el else None,
                        "price": price_el.get_text(strip=True) if price_el else None,
                        "event_type": type_el.get_text(strip=True) if type_el else None,
                    },
                    raw_excerpt=card.get_text(" ", strip=True)[:280],
                )
            )

        logs.append(f"Znaleziono kart: {len(items)}")
        return self._finish(
            started_at=started,
            items=items,
            logs=logs,
            meta={"fixture": str(FIXTURE_PATH.name)},
        )
