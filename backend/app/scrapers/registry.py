from app.scrapers.base import BaseScraper
from app.scrapers.demo_fixture import DemoFixtureScraper
from app.scrapers.gak import GakScraper
from app.scrapers.gbt import GdanskBayTechScraper
from app.scrapers.http_preview import HttpPreviewScraper
from app.scrapers.link_preview import LinkPreviewScraper
from app.scrapers.nck import NckScraper
from app.scrapers.trojmiasto import TrojmiastoScraper

SCRAPERS: dict[str, BaseScraper] = {
    scraper.id: scraper
    for scraper in (
        DemoFixtureScraper(),
        HttpPreviewScraper(),
        LinkPreviewScraper(),
        # Prawdziwe źródła wydarzeń
        GdanskBayTechScraper(),
        GakScraper(),
        NckScraper(),
        TrojmiastoScraper(),
    )
}


def list_scrapers() -> list[BaseScraper]:
    return list(SCRAPERS.values())


def get_scraper(scraper_id: str) -> BaseScraper | None:
    return SCRAPERS.get(scraper_id)
