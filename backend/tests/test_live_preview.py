"""Test "na żywo": pobiera prawdziwe dane i wypisuje ich strukturę.

Domyślnie pomijany (łączy się z internetem). Uruchomienie:

    cd backend
    python -m pytest -m live -s

Wyniki: backend/scrape_output/<źródło>_<data>.json (tylko lokalnie, w .gitignore).
"""

import asyncio

import pytest

from app.scrapers.preview import event_scrapers, preview_source

LIMIT = 10


@pytest.mark.live
@pytest.mark.parametrize("source_id", list(event_scrapers()))
def test_live_preview(source_id: str) -> None:
    events, path = asyncio.run(preview_source(source_id, limit=LIMIT))

    assert path.exists()
    assert events, f"{source_id}: brak wydarzeń — zmieniła się strona albo źródło nie działa?"
    for event in events:
        # wymagania regulaminu: każde wydarzenie ma tytuł i link do źródła
        assert event.title
        assert str(event.source_url).startswith("http")
