from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers.attractions import router as attractions_router
from app.routers.events import router as events_router
from app.routers.profile import router as profile_router
from app.routers.plan import router as plan_router
from app.routers.scraper_lab import router as scraper_lab_router
from app.routers.transit import router as transit_router
from app.routers.weather import router as weather_router
from app.services.elevenlabs_client import get_elevenlabs_status
from app.services.groq_client import get_groq_status
from app.services.supabase_client import get_supabase_status

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    description="API pomocnika mieszkańca Gdańska – baza pod hackaton",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profile_router)
app.include_router(events_router)
app.include_router(scraper_lab_router)
app.include_router(transit_router)
app.include_router(weather_router)
app.include_router(plan_router)
app.include_router(attractions_router)


@app.get("/")
def root() -> dict[str, str]:
    current = get_settings()
    return {
        "app": current.app_name,
        "status": "ok",
        "docs": "/docs",
    }


@app.get("/api/health")
def health() -> dict[str, object]:
    get_settings.cache_clear()
    current = get_settings()
    return {
        "status": "ok",
        "environment": current.environment,
        "supabase_url_loaded": bool(current.supabase_url),
        "services": {
            "supabase": get_supabase_status(current),
            "groq": get_groq_status(current),
            "elevenlabs": get_elevenlabs_status(current),
            "openrouteservice": {
                "configured": current.openrouteservice_configured,
                "ready": current.openrouteservice_configured,
                "message": (
                    "ORS włączony — pieszo po drogach; przy limicie linia prosta"
                    if current.openrouteservice_configured
                    else "Brak OPENROUTESERVICE_API_KEY — odcinki piesze jako linia prosta"
                ),
            },
        },
    }
