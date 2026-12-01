from typing import Any

from app.config import Settings


def get_elevenlabs_status(settings: Settings) -> dict[str, Any]:
    if not settings.elevenlabs_configured:
        return {
            "configured": False,
            "ready": False,
            "message": "Brak ELEVENLABS_API_KEY w .env",
        }

    try:
        from elevenlabs.client import ElevenLabs

        client = ElevenLabs(api_key=settings.elevenlabs_api_key)
        _ = client
        return {
            "configured": True,
            "ready": True,
            "message": "Klient ElevenLabs gotowy",
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "configured": True,
            "ready": False,
            "message": f"Błąd inicjalizacji ElevenLabs: {exc}",
        }
