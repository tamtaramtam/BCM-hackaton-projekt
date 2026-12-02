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
            "voice_id": settings.elevenlabs_voice_id,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "configured": True,
            "ready": False,
            "message": f"Błąd inicjalizacji ElevenLabs: {exc}",
        }


def synthesize_speech(settings: Settings, text: str, language: str | None = None) -> bytes:
    """Zwraca MP3 z ElevenLabs TTS (ten sam voice_id co agent)."""
    if not settings.elevenlabs_configured:
        raise RuntimeError("Brak ELEVENLABS_API_KEY w .env")

    cleaned = " ".join(text.split()).strip()
    if not cleaned:
        raise ValueError("Pusty tekst")
    if len(cleaned) > 1200:
        cleaned = cleaned[:1200]

    lang = (language or "pl").strip().lower()
    language_code = {"pl": "pl", "en": "en", "uk": "uk"}.get(lang, "pl")

    from elevenlabs.client import ElevenLabs

    client = ElevenLabs(api_key=settings.elevenlabs_api_key)
    stream = client.text_to_speech.convert(
        voice_id=settings.elevenlabs_voice_id,
        text=cleaned,
        model_id=settings.elevenlabs_tts_model,
        output_format="mp3_44100_128",
        language_code=language_code,
    )
    chunks: list[bytes] = []
    for chunk in stream:
        if isinstance(chunk, bytes):
            chunks.append(chunk)
        elif isinstance(chunk, bytearray):
            chunks.append(bytes(chunk))
    return b"".join(chunks)
