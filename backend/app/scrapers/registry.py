from app.scrapers.base import BaseScraper
from app.scrapers.demo_fixture import DemoFixtureScraper
from app.scrapers.http_preview import HttpPreviewScraper
from app.scrapers.team_sandbox import TeamSandboxScraper

SCRAPERS: dict[str, BaseScraper] = {
    scraper.id: scraper
    for scraper in (
        DemoFixtureScraper(),
        HttpPreviewScraper(),
        TeamSandboxScraper(),
    )
}


def list_scrapers() -> list[BaseScraper]:
    return list(SCRAPERS.values())


def get_scraper(scraper_id: str) -> BaseScraper | None:
    return SCRAPERS.get(scraper_id)
