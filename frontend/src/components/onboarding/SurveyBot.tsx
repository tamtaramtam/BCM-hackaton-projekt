import { useEffect, useId, useRef, useState } from 'react'
import type { MessagePayload } from '@elevenlabs/client'
import { ConversationProvider, useConversation, useConversationClientTool } from '@elevenlabs/react'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { surveyFromAgent } from '../../lib/surveyMatch'
import { AGE_RANGE_LABELS, INTEREST_LABELS } from '../../types/labels'
import type { ProfilePreferences } from '../../types/user'
import { useLanguage } from '../../context/language'
import { beginAgentSession, isElevenLabsConfigured } from '../workspace/ElevenLabsAssistant'

type ChatLine = { id: string; role: 'assistant' | 'user'; text: string }

type SurveyBotProps = {
  onSaved: (preferences: ProfilePreferences) => void
  onManual: () => void
}

export function SurveyBot(props: SurveyBotProps) {
  const { t } = useLanguage()
  if (!isElevenLabsConfigured()) {
    return (
      <div className="survey-chat__fallback">
        <p>{t('surveyUnavailable')}</p>
        <button type="button" className="btn btn--primary" onClick={props.onManual}>
          {t('fillMyself')}
        </button>
      </div>
    )
  }

  return (
    <ConversationProvider>
      <SurveyChat {...props} />
    </ConversationProvider>
  )
}

function SurveyChat({ onSaved, onManual }: SurveyBotProps) {
  const { t } = useLanguage()
  const { freeTime } = useDayPlanner()
  const [lines, setLines] = useState<ChatLine[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [voice, setVoice] = useState(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const queueRef = useRef<string[]>([])
  const booted = useRef(false)
  const saved = useRef(false)
  const pendingMode = useRef<'text' | 'voice' | null>(null)
  const voiceRef = useRef(false)
  const onSavedRef = useRef(onSaved)
  const freeTimeRef = useRef(freeTime)
  const inputId = useId()
  onSavedRef.current = onSaved
  freeTimeRef.current = freeTime
  voiceRef.current = voice

  const surveyVars = {
    survey_mode: 'ankieta',
    survey_greeting:
      'Cześć! Opowiedz, co lubisz robić w wolnym czasie. Dopasuję to do kategorii w aplikacji.',
  }

  const { startSession, endSession, status, isSpeaking, isListening, isMuted, setMuted, sendUserMessage } =
    useConversation({
      onDisconnect: () => {
        const next = pendingMode.current
        pendingMode.current = null
        if (!next) return
        void beginAgentSession(startRef.current, freeTimeRef.current, next === 'text', surveyVars).catch(
          () => {
            setError(t('switchFailed'))
          },
        )
      },
      onError: (err) => {
        setWaiting(false)
        if (voiceRef.current) {
          setVoice(false)
          pendingMode.current = 'text'
          endRef.current()
          setError(t('micUnavailable'))
          return
        }
        setError(typeof err === 'string' ? err : t('connectFailed'))
      },
      onMessage: (msg: MessagePayload) => {
        const text = msg.message?.trim()
        if (!text) return
        const fromAgent = msg.role === 'agent' || msg.source === 'ai'
        if (!fromAgent) {
          if (!voiceRef.current) return
          setLines((current) => {
            const last = current[current.length - 1]
            if (last?.role === 'user' && last.text === text) return current
            return [...current, { id: `u-${msg.event_id ?? Date.now()}`, role: 'user', text }]
          })
          return
        }
        const id = `s-${msg.event_id}`
        setWaiting(false)
        setLines((current) => {
          const index = current.findIndex((item) => item.id === id)
          const next = { id, role: 'assistant' as const, text }
          if (index === -1) return [...current, next]
          const copy = current.slice()
          copy[index] = next
          return copy
        })
      },
    })

  const startRef = useRef(startSession)
  const sendRef = useRef(sendUserMessage)
  const endRef = useRef(endSession)
  startRef.current = startSession
  sendRef.current = sendUserMessage
  endRef.current = endSession

  useConversationClientTool('save_profile_survey', async (params: Record<string, unknown>) => {
    const { preferences, error: matchError } = surveyFromAgent(params)
    if (matchError) return matchError
    if (saved.current) return 'Ankieta jest już zapisana.'
    saved.current = true
    onSavedRef.current(preferences)
    const labels = preferences.interests.map((id) => INTEREST_LABELS[id]).join(', ')
    const age = preferences.age_range ? AGE_RANGE_LABELS[preferences.age_range] : ''
    return `Zapisano. Kategorie: ${labels}. Wiek: ${age}. Potwierdź to jednym zdaniem.`
  })

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void beginAgentSession(startRef.current, freeTimeRef.current, true, surveyVars).catch(() => {
      booted.current = false
      setError(t('connectFailed'))
    })
    return () => {
      endRef.current()
    }
  }, [])

  useEffect(() => {
    if (status !== 'connected') return
    const queued = queueRef.current.splice(0)
    for (const text of queued) sendRef.current(text)
  }, [status])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [lines, waiting])

  useEffect(() => {
    const focus = window.setTimeout(() => inputRef.current?.focus(), 80)
    return () => window.clearTimeout(focus)
  }, [])

  function connect(mode: 'text' | 'voice') {
    setError(null)
    setVoice(mode === 'voice')
    if (status === 'connected' || status === 'connecting') {
      pendingMode.current = mode
      endSession()
      return
    }
    void beginAgentSession(startSession, freeTimeRef.current, mode === 'text', surveyVars).catch(() => {
      setError(t('connectFailed'))
    })
  }

  function send(text: string) {
    const value = text.trim()
    if (!value) return
    setDraft('')
    setWaiting(true)
    setError(null)
    setLines((current) => [...current, { id: `u-${Date.now()}`, role: 'user', text: value }])
    if (status === 'connected') sendUserMessage(value)
    else queueRef.current.push(value)
  }

  return (
    <form
      className="survey-chat"
      onSubmit={(event) => {
        event.preventDefault()
        send(draft)
      }}
    >
      <div className="survey-chat__bar">
        <p className="survey-chat__wait" aria-live="polite">
          {status === 'connecting'
            ? t('surveyConnecting')
            : voice
              ? isSpeaking
                ? t('surveySpeaking')
                : isListening
                  ? t('surveyListening')
                  : t('surveyVoice')
              : waiting
                ? t('surveyWriting')
                : t('surveyTypeOrTalk')}
        </p>
        <div className="survey-chat__modes">
          {voice ? (
            <>
              <button type="button" className="btn btn--ghost btn--compact" onClick={() => setMuted(!isMuted)}>
                {isMuted ? t('micOn') : t('micOff')}
              </button>
              <button type="button" className="btn btn--ghost btn--compact" onClick={() => connect('text')}>
                {t('textOnly')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              disabled={status === 'connecting'}
              onClick={() => connect('voice')}
            >
              {t('talk')}
            </button>
          )}
        </div>
      </div>
      <div className="survey-chat__log" ref={listRef} aria-live="polite">
        {lines.length === 0 && <p className="survey-chat__wait">{t('surveyConnecting')}</p>}
        {lines.map((line) => (
          <p key={line.id} className={`survey-chat__bubble survey-chat__bubble--${line.role}`}>
            {line.text}
          </p>
        ))}
        {waiting && !voice && <p className="survey-chat__wait">{t('surveyWriting')}</p>}
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="survey-chat__composer">
        <label className="sr-only" htmlFor={inputId}>
          {t('surveyPlaceholder')}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('surveyPlaceholder')}
          autoComplete="off"
        />
        <button type="submit" className="btn btn--primary" disabled={!draft.trim()}>
          {t('send')}
        </button>
      </div>
      <button type="button" className="btn btn--ghost" onClick={onManual}>
        {t('chooseManual')}
      </button>
    </form>
  )
}
