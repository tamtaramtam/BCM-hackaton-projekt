from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.config import get_settings
from app.services.elevenlabs_client import synthesize_speech

router = APIRouter(prefix="/api", tags=["tts"])


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1200)
    language: str | None = Field(default=None, description="pl | en | uk — na razie wspólny głos multilingual")


@router.post("/tts")
def tts(body: TtsRequest) -> Response:
    """Narracja touru / krótkie komunikaty głosem ElevenLabs (ten sam voice co agent)."""
    settings = get_settings()
    if not settings.elevenlabs_configured:
        raise HTTPException(status_code=503, detail="ElevenLabs nie jest skonfigurowane (ELEVENLABS_API_KEY).")
    try:
        audio = synthesize_speech(settings, body.text, body.language)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"ElevenLabs TTS: {exc}") from exc
    if not audio:
        raise HTTPException(status_code=502, detail="ElevenLabs zwróciło pusty audio.")
    return Response(content=audio, media_type="audio/mpeg")
