from typing import Any

from app.scrapers.base import BaseScraper, ScraperItem


class TeamSandboxScraper(BaseScraper):
    id = "team_sandbox"
    name = "Sandbox ekipy (do edycji)"
    description = (
        "Pusty scraper pod eksperymenty. Edytujcie plik "
        "backend/app/scrapers/team_sandbox.py i odpalajcie z Labu."
    )

    async def run(self, params: dict[str, Any] | None = None) -> Any:
        started = self._started()
        logs = [
            "To jest placeholder.",
            "Wklejcie tu BeautifulSoup / httpx i zwracajcie ScraperItem.",
            f"params={params or {}}",
        ]

        # Przykład kształtu wyniku — zamieńcie na prawdziwy parsing.
        items = [
            ScraperItem(
                title="(sandbox) Przykładowy wynik",
                source_url="https://example.com",
                data={
                    "hint": "Zastąp ten item prawdziwymi danymi z waszego źródła",
                    "params": params or {},
                },
                raw_excerpt="Edytuj TeamSandboxScraper.run()",
            )
        ]

        return self._finish(started_at=started, items=items, logs=logs)
