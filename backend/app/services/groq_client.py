from typing import Any

from app.config import Settings


def get_groq_status(settings: Settings) -> dict[str, Any]:
    if not settings.groq_configured:
        return {
            "configured": False,
            "ready": False,
            "message": "Brak GROQ_API_KEY w .env",
        }

    try:
        from groq import Groq

        client = Groq(api_key=settings.groq_api_key)
        _ = client
        return {
            "configured": True,
            "ready": True,
            "message": "Klient Groq gotowy",
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "configured": True,
            "ready": False,
            "message": f"Błąd inicjalizacji Groq: {exc}",
        }
