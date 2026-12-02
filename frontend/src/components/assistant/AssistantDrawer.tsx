import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import type { MessagePayload } from '@elevenlabs/client'
import { useConversation } from '@elevenlabs/react'
import { useLanguage } from '../../context/language'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { PlanRouteMap } from '../plan/PlanRouteMap'
import { Sheet } from '../ui/Sheet'
import { Orb, type AgentState } from '../agent/Orb'
import { Message, MessageContent } from '../agent/Message'
import { Response } from '../agent/Response'
import { beginAgentSession, ElevenLabsAssistant, isElevenLabsConfigured } from '../workspace/ElevenLabsAssistant'
import { PlanSketch } from './PlanSketch'
import {
  AgentSurfaceProvider,
  setPlanExpandHandler,
  type AgentSurface,
} from './agentSurface'

type ChatMessage = { id: string; role: 'assistant' | 'user'; text: string }

/** Jedna rozmowa: małe okno do pytań i duże okno planu, bez rozłączania agenta. */
export function AgentChrome({ children }: { children: ReactNode }) {
  const [surface, setSurface] = useState<AgentSurface>('closed')
  const api = useMemo(
    () => ({
      surface,
      openAsk: () => setSurface('ask'),
      openDesk: () => setSurface('desk'),
      close: () => setSurface('closed'),
    }),
    [surface],
  )

  useEffect(() => {
    setPlanExpandHandler(() => setSurface('desk'))
    return () => setPlanExpandHandler(null)
  }, [])

  return (
    <AgentSurfaceProvider value={api}>
      {isElevenLabsConfigured() && (
        <ElevenLabsAssistant>
          <AgentRuntime surface={surface} setSurface={setSurface} />
        </ElevenLabsAssistant>
      )}
      {children}
    </AgentSurfaceProvider>
  )
}

function AgentRuntime({
  surface,
  setSurface,
}: {
  surface: AgentSurface
  setSurface: (next: AgentSurface) => void
}) {
  const { plan, freeTime } = useDayPlanner()
  const { t } = useLanguage()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [voice, setVoice] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const queueRef = useRef<string[]>([])
  const pendingMode = useRef<'text' | 'voice' | null>(null)
  const booted = useRef(false)
  const freeTimeRef = useRef(freeTime)
  const inputId = useId()
  freeTimeRef.current = freeTime

  const { startSession, endSession, status, isSpeaking, isListening, isMuted, setMuted, sendUserMessage } =
    useConversation({
      onConnect: () => setError(null),
      onDisconnect: () => {
        const next = pendingMode.current
        pendingMode.current = null
        if (!next) return
        void beginAgentSession(startSession, freeTimeRef.current, next === 'text').catch(() => {
          setError(t('switchFailed'))
        })
      },
      onError: (err) => {
        const text = typeof err === 'string' ? err : t('connectFailed')
        if (voice) {
          setVoice(false)
          pendingMode.current = 'text'
          endSession()
          setError(t('micUnavailable'))
          return
        }
        setError(text)
      },
      onMessage: (msg: MessagePayload) => {
        const text = msg.message?.trim()
        if (!text) return
        const fromAgent = msg.role === 'agent' || msg.source === 'ai'
        if (!fromAgent) return
        const id = `e-${msg.event_id}`
        setWaiting(false)
        setMessages((current) => {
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
  startRef.current = startSession
  sendRef.current = sendUserMessage

  useEffect(() => {
    if (surface === 'closed' || booted.current) return
    booted.current = true
    void beginAgentSession(startRef.current, freeTimeRef.current, true).catch(() => {
      booted.current = false
      setError(t('connectFailed'))
    })
  }, [surface])

  useEffect(() => {
    if (status !== 'connected') return
    const queued = queueRef.current.splice(0)
    for (const text of queued) sendRef.current(text)
  }, [status])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, waiting, surface])

  useEffect(() => {
    if (surface === 'closed') return
    const focus = window.setTimeout(() => inputRef.current?.focus(), 60)
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && surface === 'ask') setSurface('closed')
    }
    document.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(focus)
      document.removeEventListener('keydown', onKey)
    }
  }, [surface, setSurface])

  function connect(mode: 'text' | 'voice') {
    setError(null)
    setVoice(mode === 'voice')
    if (status === 'connected' || status === 'connecting') {
      pendingMode.current = mode
      endSession()
      return
    }
    void beginAgentSession(startSession, freeTimeRef.current, mode === 'text').catch(() => {
      setError(t('connectFailed'))
    })
  }

  function send(text: string) {
    const value = text.trim()
    if (!value) return
    setDraft('')
    setWaiting(true)
    setMessages((current) => [...current, { id: `u-${Date.now()}`, role: 'user', text: value }])
    if (status === 'connected') sendUserMessage(value)
    else queueRef.current.push(value)
  }

  const agentState: AgentState = isSpeaking
    ? 'talking'
    : isListening && voice
      ? 'listening'
      : waiting || status === 'connecting' || plan.status === 'loading'
        ? 'thinking'
        : null

  const statusLabel =
    status === 'connecting'
      ? t('surveyConnecting')
      : error
        ? t('connectionLost')
        : voice
          ? isSpeaking
            ? t('surveySpeaking')
            : isListening
              ? t('surveyListening')
              : t('surveyVoice')
          : waiting
            ? t('surveyWriting')
            : surface === 'desk'
              ? t('canType')
              : t('askOrTalk')

  const chat = (
    <section className="assistant-chat" aria-label={t('assistant')}>
      <div className="assistant__status">
        <span className="assistant__orb">
          <Orb agentState={agentState} colors={['#c8102e', '#d4a017']} />
        </span>
        <span aria-live="polite">{statusLabel}</span>
        <div className="assistant__modes">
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

      <div className="assistant__thread" ref={listRef}>
        {messages.length === 0 && (
          <p className="assistant__wait">
            {status === 'connected'
              ? surface === 'desk'
                ? t('deskHint')
                : t('askHint')
              : t('surveyConnecting')}
          </p>
        )}
        {messages.map((message) => (
          <Message key={message.id} from={message.role}>
            <MessageContent>
              <Response>{message.text}</Response>
            </MessageContent>
          </Message>
        ))}
      </div>

      {error && <p className="el-assistant__error">{error}</p>}

      <form
        className="assistant__composer"
        onSubmit={(event) => {
          event.preventDefault()
          send(draft)
        }}
      >
        <label className="sr-only" htmlFor={inputId}>
          {t('askPlaceholder')}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          autoComplete="off"
          placeholder={surface === 'desk' ? t('deskPlaceholder') : t('askPlaceholder')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={!draft.trim()}>
          {t('send')}
        </button>
      </form>
    </section>
  )

  return (
    <>
      {surface !== 'desk' && (
        <button
          type="button"
          className={`ask-fab ${surface === 'ask' ? 'is-open' : ''}`}
          aria-expanded={surface === 'ask'}
          aria-controls="ask-panel"
          onClick={() => setSurface(surface === 'ask' ? 'closed' : 'ask')}
        >
          <span className="ask-fab__mark" aria-hidden="true">
            AI
          </span>
          <span className="sr-only">{surface === 'ask' ? t('askClose') : t('askOpen')}</span>
        </button>
      )}

      {surface === 'ask' && (
        <div className="ask-pop" id="ask-panel" role="dialog" aria-label={t('askOpen')}>
          <header className="ask-pop__head">
            <strong>{t('askTitle')}</strong>
            <button type="button" className="btn btn--ghost btn--compact" onClick={() => setSurface('desk')}>
              {t('buildMyPlan')}
            </button>
            <button type="button" className="ask-pop__close" onClick={() => setSurface('closed')} aria-label={t('close')}>
              ×
            </button>
          </header>
          {chat}
        </div>
      )}

      <Sheet
        open={surface === 'desk'}
        onClose={() => setSurface('closed')}
        title={t('yourPlan')}
        variant="auto"
        size="full"
        className="assistant"
      >
        <div className="assistant-layout">
          {chat}
          <aside className="assistant-stage" aria-label={t('planPreview')}>
            <div className="assistant-map">
              <PlanRouteMap items={plan.items} start={freeTime.start} />
            </div>
            <div className="assistant-sketch">
              <p className="assistant-sketch__label">
                {t('tipPlan')}
                {plan.status === 'loading' && <span className="plan__busy">{t('recalculating')}</span>}
              </p>
              <PlanSketch />
            </div>
          </aside>
        </div>
      </Sheet>
    </>
  )
}
