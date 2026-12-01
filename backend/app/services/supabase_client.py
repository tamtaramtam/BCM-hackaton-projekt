from typing import Any

from app.config import Settings


def get_supabase_status(settings: Settings) -> dict[str, Any]:
    if not settings.supabase_configured:
        return {
            "configured": False,
            "ready": False,
            "message": "Brak SUPABASE_URL lub SUPABASE_ANON_KEY w .env",
        }

    try:
        from supabase import create_client

        client = create_client(settings.supabase_url, settings.supabase_anon_key)
        # Lekki ping: klient powstaje bez błędu = konfiguracja OK na start.
        _ = client
        return {
            "configured": True,
            "ready": True,
            "message": "Klient Supabase gotowy",
        }
    except Exception as exc:  # noqa: BLE001 - status endpoint ma być odporny
        return {
            "configured": True,
            "ready": False,
            "message": f"Błąd inicjalizacji Supabase: {exc}",
        }
