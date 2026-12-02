from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = BACKEND_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
    )

    app_name: str = "Gdańsk na dziś"
    environment: str = "development"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    # Skąd GET /api/events bierze dane: "supabase" (domyślnie) albo "local"
    # (najnowsze pliki z backend/scrape_output/ — tylko do testów na własnym komputerze).
    events_data_source: str = "supabase"

    # Wymagany do zapisu scraperów do bazy (params.admin_token), gdy ustawiony.
    admin_token: str = ""

    groq_api_key: str = ""
    elevenlabs_api_key: str = ""
    # Głos touru / TTS — domyślnie ten sam co agent „Pomocnik-aplikacji”.
    elevenlabs_voice_id: str = "cjVigY5qzO86Huf0OWal"
    elevenlabs_tts_model: str = "eleven_multilingual_v2"

    # C1 — komunikacja (GTFS ZTM Gdańsk)
    mobility_db_refresh_token: str = ""  # opcjonalnie; bez niego GTFS z linku producenta
    transit_data_dir: str = ""  # domyślnie backend/transit_data
    transit_data_url: str = ""  # publiczny katalog z plikami transit_YYYYMMDD.json.gz (np. Supabase Storage)

    # Miejsca stałe (OpenStreetMap)
    attractions_data_dir: str = ""  # domyślnie backend/attractions_data
    attractions_data_url: str = ""  # publiczny URL pliku attractions_gdansk.json (produkcja)

    # C4 — pogoda
    weatherapi_key: str = ""

    # Routing pieszy po drogach/chodnikach (OpenRouteService). Puste = zawsze linia prosta.
    openrouteservice_api_key: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_anon_key)

    @property
    def groq_configured(self) -> bool:
        return bool(self.groq_api_key)

    @property
    def elevenlabs_configured(self) -> bool:
        return bool(self.elevenlabs_api_key)

    @property
    def openrouteservice_configured(self) -> bool:
        return bool(self.openrouteservice_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
