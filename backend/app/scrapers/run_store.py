from collections import deque

from app.scrapers.base import ScraperRunResult

_MAX_RUNS = 30
_runs: deque[ScraperRunResult] = deque(maxlen=_MAX_RUNS)


def add_run(result: ScraperRunResult) -> ScraperRunResult:
    _runs.appendleft(result)
    return result


def list_runs(limit: int = 20) -> list[ScraperRunResult]:
    return list(_runs)[: max(1, min(limit, _MAX_RUNS))]


def clear_runs() -> None:
    _runs.clear()
