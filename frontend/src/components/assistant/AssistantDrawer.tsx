import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import type { MessagePayload } from '@elevenlabs/client'
import { useConversation } from '@elevenlabs/react'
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
          setError('Nie udało się przełączyć rozmowy.')
        })
      },
      onError: (err) => {
        const text = typeof err === 'string' ? err : 'Błąd połączenia z asystentem'
        if (voice) {
          setVoice(false)
          pendingMode.current = 'text'
          endSession()
          setError('Mikrofon niedostępny. Zostało pisanie.')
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
      setError('Nie udało się połączyć z asystentem.')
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
      setError('Nie udało się połączyć z asystentem.')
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
      ? 'Łączę z asystentem…'
      : error
        ? 'Połączenie przerwane'
        : voice
          ? isSpeaking
            ? 'Mówi…'
            : isListening
              ? 'Słucha…'
              : 'Rozmowa głosowa'
          : waiting
            ? 'Asystent pisze…'
            : surface === 'desk'
              ? 'Możesz pisać'
              : 'Pytaj o stronę'

  const chat = (
    <section className="assistant-chat" aria-label="Rozmowa z asystentem">
      <div className="assistant__status">
        <span className="assistant__orb">
          <Orb agentState={agentState} colors={['#c8102e', '#d4a017']} />
        </span>
        <span aria-live="polite">{statusLabel}</span>
        <div className="assistant__modes">
          {voice ? (
            <>
              <button type="button" className="btn btn--ghost btn--compact" onClick={() => setMuted(!isMuted)}>
                {isMuted ? 'Włącz mikrofon' : 'Wycisz mikrofon'}
              </button>
              <button type="button" className="btn btn--ghost btn--compact" onClick={() => connect('text')}>
                Tylko pisanie
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--ghost btn--compact"
              disabled={status === 'connecting'}
              onClick={() => connect('voice')}
            >
              Mów
            </button>
          )}
        </div>
      </div>

      <div className="assistant__thread" ref={listRef}>
        {messages.length === 0 && (
          <p className="assistant__wait">
            {status === 'connected'
              ? surface === 'desk'
                ? 'Napisz, jaki dzień chcesz ułożyć. Plan obok zmienia się razem z rozmową.'
                : 'Pytaj o całą stronę: jak działa, co dziś jest w Gdańsku, jak ułożyć dzień.'
              : 'Łączę z asystentem…'}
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
          Wiadomość do asystenta
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          autoComplete="off"
          placeholder={surface === 'desk' ? 'Np. po południu park i kawiarnia' : 'Zapytaj o stronę albo o Gdańsk'}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={!draft.trim()}>
          Wyślij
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
          <span className="sr-only">{surface === 'ask' ? 'Zamknij asystenta' : 'Otwórz asystenta'}</span>
        </button>
      )}

      {surface === 'ask' && (
        <div className="ask-pop" id="ask-panel" role="dialog" aria-label="Zapytaj asystenta">
          <header className="ask-pop__head">
            <strong>Zapytaj</strong>
            <button type="button" className="btn btn--ghost btn--compact" onClick={() => setSurface('desk')}>
              Ułóż plan
            </button>
            <button type="button" className="ask-pop__close" onClick={() => setSurface('closed')} aria-label="Zamknij">
              ×
            </button>
          </header>
          {chat}
        </div>
      )}

      <Sheet
        open={surface === 'desk'}
        onClose={() => setSurface('closed')}
        title="Plan z asystentem"
        variant="auto"
        size="full"
        className="assistant"
      >
        <div className="assistant-layout">
          {chat}
          <aside className="assistant-stage" aria-label="Podgląd planu w trakcie rozmowy">
            <div className="assistant-map">
              <PlanRouteMap items={plan.items} start={freeTime.start} />
            </div>
            <div className="assistant-sketch">
              <p className="assistant-sketch__label">
                Plan
                {plan.status === 'loading' && <span className="plan__busy">przeliczam…</span>}
              </p>
              <PlanSketch />
            </div>
          </aside>
        </div>
      </Sheet>
    </>
  )
}
