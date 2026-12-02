import type { Language } from '../i18n/messages'

const LANG_TAG: Record<Language, string> = {
  pl: 'pl-PL',
  en: 'en-US',
  uk: 'uk-UA',
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''

let currentAudio: HTMLAudioElement | null = null
let objectUrl: string | null = null
let speakGeneration = 0
let abortController: AbortController | null = null

function pickVoice(lang: Language): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null
  const tag = LANG_TAG[lang]
  const voices = window.speechSynthesis.getVoices()
  const exact = voices.find((voice) => voice.lang === tag)
  if (exact) return exact
  const prefix = tag.slice(0, 2)
  return voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix)) ?? null
}

function speakBrowser(text: string, language: Language, generation: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      resolve()
      return
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text.trim())
    utterance.lang = LANG_TAG[language]
    utterance.rate = 1.02
    const voice = pickVoice(language)
    if (voice) utterance.voice = voice
    utterance.onend = () => resolve()
    utterance.onerror = () => resolve()

    const start = () => {
      if (generation !== speakGeneration) {
        resolve()
        return
      }
      window.speechSynthesis.speak(utterance)
    }

    if (window.speechSynthesis.getVoices().length === 0) {
      window.speechSynthesis.addEventListener(
        'voiceschanged',
        () => {
          const ready = pickVoice(language)
          if (ready) utterance.voice = ready
          start()
        },
        { once: true },
      )
      return
    }
    start()
  })
}

function stopAudio() {
  if (currentAudio) {
    currentAudio.pause()
    currentAudio.src = ''
    currentAudio = null
  }
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl)
    objectUrl = null
  }
}

/** Przerwij bieżącą wypowiedź (ElevenLabs albo przeglądarka). */
export function cancelSpeech() {
  speakGeneration += 1
  abortController?.abort()
  abortController = null
  stopAudio()
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel()
  }
}

/**
 * Czyta tekst: najpierw ElevenLabs TTS (ten sam głos co agent),
 * przy błędzie / braku klucza — Web Speech API.
 * Stare / anulowane requesty nie odtwarzają się.
 */
export async function speak(text: string, language: Language): Promise<void> {
  const cleaned = text.trim()
  if (!cleaned) return
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return
  }

  const generation = ++speakGeneration
  abortController?.abort()
  const controller = new AbortController()
  abortController = controller
  stopAudio()
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel()
  }

  try {
    const response = await fetch(`${API_BASE_URL}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleaned, language }),
      signal: controller.signal,
    })
    if (generation !== speakGeneration) return
    if (response.ok) {
      const blob = await response.blob()
      if (generation !== speakGeneration) return
      if (blob.size > 0) {
        objectUrl = URL.createObjectURL(blob)
        const audio = new Audio(objectUrl)
        currentAudio = audio
        await new Promise<void>((resolve) => {
          audio.onended = () => {
            if (generation === speakGeneration) stopAudio()
            resolve()
          }
          audio.onerror = () => resolve()
          void audio.play().catch(() => resolve())
        })
        return
      }
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    /* fallback poniżej */
  }

  if (generation !== speakGeneration) return
  await speakBrowser(cleaned, language, generation)
}
