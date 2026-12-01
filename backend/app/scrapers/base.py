from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field


class ScraperItem(BaseModel):
    """Surowy wynik scrapera — najlepiej blisko modelu Event, ale luźniejszy na testy."""

    title: str | None = None
    data: dict[str, Any] = Field(default_factory=dict)
    source_url: str | None = None
    raw_excerpt: str | None = None


class ScraperRunResult(BaseModel):
    scraper_id: str
    scraper_name: str
    ok: bool
    started_at: datetime
    finished_at: datetime
    item_count: int = 0
    items: list[ScraperItem] = Field(default_factory=list)
    logs: list[str] = Field(default_factory=list)
    error: str | None = None
    meta: dict[str, Any] = Field(default_factory=dict)


class BaseScraper(ABC):
    id: str
    name: str
    description: str = ""

    @abstractmethod
    async def run(self, params: dict[str, Any] | None = None) -> ScraperRunResult:
        raise NotImplementedError

    def _started(self) -> datetime:
        return datetime.now(timezone.utc)

    def _finish(
        self,
        *,
        started_at: datetime,
        items: list[ScraperItem],
        logs: list[str],
        ok: bool = True,
        error: str | None = None,
        meta: dict[str, Any] | None = None,
    ) -> ScraperRunResult:
        return ScraperRunResult(
            scraper_id=self.id,
            scraper_name=self.name,
            ok=ok,
            started_at=started_at,
            finished_at=datetime.now(timezone.utc),
            item_count=len(items),
            items=items,
            logs=logs,
            error=error,
            meta=meta or {},
        )
