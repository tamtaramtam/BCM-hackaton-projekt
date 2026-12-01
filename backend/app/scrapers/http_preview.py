from typing import Any
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup

from app.scrapers.base import BaseScraper, ScraperItem


class HttpPreviewScraper(BaseScraper):
    id = "http_preview"
    name = "HTTP preview (URL)"
    description = (
        "Pobiera podany URL i pokazuje status, tytuł strony oraz wycinek HTML/tekstu. "
        "Do szybkiego podglądu źródła przed pisaniem właściwego scrapera."
    )

    async def run(self, params: dict[str, Any] | None = None) -> Any:
        started = self._started()
        logs: list[str] = []
        params = params or {}
        url = (params.get("url") or "").strip()

        if not url:
            return self._finish(
                started_at=started,
                items=[],
                logs=["Podaj params.url"],
                ok=False,
                error="Brak URL",
            )

        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"}:
            return self._finish(
                started_at=started,
                items=[],
                logs=[f"Niedozwolony schemat: {parsed.scheme}"],
                ok=False,
                error="URL musi zaczynać się od http:// lub https://",
            )

        logs.append(f"GET {url}")
        try:
            async with httpx.AsyncClient(
                follow_redirects=True,
                timeout=20.0,
                headers={"User-Agent": "GdanskNaDzis-ScraperLab/0.1 (+hackaton)"},
            ) as client:
                response = await client.get(url)
        except Exception as exc:  # noqa: BLE001
            return self._finish(
                started_at=started,
                items=[],
                logs=logs + [str(exc)],
                ok=False,
                error=f"Request failed: {exc}",
            )

        logs.append(f"HTTP {response.status_code}, {len(response.content)} bajtów")
        content_type = response.headers.get("content-type", "")
        text = response.text
        soup = BeautifulSoup(text, "html.parser")
        title = soup.title.get_text(strip=True) if soup.title else None

        # Prosta ściągawka linków / nagłówków — przydatne przy reverse-engineeringeniu listingu
        headings = [h.get_text(" ", strip=True) for h in soup.select("h1, h2, h3")[:15]]
        links = []
        for a in soup.select("a[href]")[:30]:
            href = a.get("href")
            label = a.get_text(" ", strip=True)
            if href:
                links.append({"text": label[:120], "href": href})

        item = ScraperItem(
            title=title or url,
            source_url=str(response.url),
            data={
                "status_code": response.status_code,
                "content_type": content_type,
                "headings": headings,
                "sample_links": links,
            },
            raw_excerpt=text[:2500],
        )

        return self._finish(
            started_at=started,
            items=[item],
            logs=logs,
            ok=response.is_success,
            error=None if response.is_success else f"HTTP {response.status_code}",
            meta={"final_url": str(response.url)},
        )
