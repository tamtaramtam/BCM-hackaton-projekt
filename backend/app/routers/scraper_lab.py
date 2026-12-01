from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.scrapers.registry import get_scraper, list_scrapers
from app.scrapers.run_store import add_run, clear_runs, list_runs

router = APIRouter(prefix="/api/lab", tags=["scraper-lab"])


class RunScraperRequest(BaseModel):
    params: dict[str, Any] = Field(default_factory=dict)


@router.get("/scrapers")
def lab_list_scrapers() -> dict[str, object]:
    return {
        "scrapers": [
            {
                "id": scraper.id,
                "name": scraper.name,
                "description": scraper.description,
            }
            for scraper in list_scrapers()
        ]
    }


@router.post("/scrapers/{scraper_id}/run")
async def lab_run_scraper(scraper_id: str, body: RunScraperRequest | None = None) -> dict[str, object]:
    scraper = get_scraper(scraper_id)
    if scraper is None:
        raise HTTPException(status_code=404, detail=f"Nieznany scraper: {scraper_id}")

    params = body.params if body else {}
    result = await scraper.run(params)
    add_run(result)
    return result.model_dump(mode="json")


@router.get("/runs")
def lab_list_runs(limit: int = 20) -> dict[str, object]:
    runs = list_runs(limit=limit)
    return {"count": len(runs), "runs": [run.model_dump(mode="json") for run in runs]}


@router.delete("/runs")
def lab_clear_runs() -> dict[str, str]:
    clear_runs()
    return {"status": "cleared"}
