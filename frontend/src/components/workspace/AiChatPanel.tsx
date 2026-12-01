import { useEffect, useRef, useState } from 'react'
import { Message, MessageContent } from '../agent/Message'
import { Orb, type AgentState } from '../agent/Orb'
import { Response } from '../agent/Response'
import { RangeMap } from './RangeMap'
import { DEMO_EVENTS } from '../../data/demoEvents'

type ChatMessage = {
  id: string
  role: 'assistant' | 'user'
  text: string
  streaming?: boolean
}

const WELCOME =
  'Cześć! Jestem asystentem **Gdańsk na dziś**. Zapytaj np. „Co mogę zrobić dziś po 17 we Wrzeszczu?”.'

const FALLBACK_REPLY =
  'Asystent AI podłączymy wkrótce (**Groq** / **ElevenLabs**).\n\n1. Powiedz, skąd ruszasz\n2. Ile masz czasu i budżetu\n3. Co lubisz robić\n\nNa razie to podgląd UI agenta.'

const SUGGESTED_PROMPTS = [
  'Zaplanuj mi spokojne popołudnie',
  'Co ciekawego jest blisko mnie?',
  'Pokaż bezpłatne wydarzenia dla rodziny',
]

function tokenize(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0)
}

type AiChatPanelProps = {
  initialPrompt?: string
  hideMap?: boolean
}

export function AiChatPanel({ initialPrompt, hideMap = false }: AiChatPanelProps = {}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', role: 'assistant', text: WELCOME },
  ])
  const [draft, setDraft] = useState(initialPrompt ?? '')
  const [agentState, setAgentState] = useState<AgentState>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)
  const streamTimer = useRef<number | null>(null)
  const initialPromptSent = useRef(false)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, agentState])

  useEffect(() => {
    return () => {
      if (streamTimer.current) window.clearInterval(streamTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!initialPrompt || initialPromptSent.current) return
    initialPromptSent.current = true
    setDraft('')
    setMessages((current) => [
      ...current,
      { id: `u-${Date.now()}`, role: 'user', text: initialPrompt },
    ])
    setAgentState('thinking')
    window.setTimeout(() => {
      streamAssistant(FALLBACK_REPLY)
    }, 550)
  }, [initialPrompt])

  function streamAssistant(fullText: string) {
    if (streamTimer.current) window.clearInterval(streamTimer.current)

    const id = `a-${Date.now()}`
    const tokens = tokenize(fullText)
    let index = 0

    setAgentState('talking')
    setMessages((current) => [...current, { id, role: 'assistant', text: '\u200B', streaming: true }])

    streamTimer.current = window.setInterval(() => {
      index += 1
      const next = tokens.slice(0, index).join('')
      setMessages((current) =>
        current.map((message) =>
          message.id === id ? { ...message, text: next || '\u200B' } : message,
        ),
      )

      if (index >= tokens.length) {
        if (streamTimer.current) window.clearInterval(streamTimer.current)
        streamTimer.current = null
        setMessages((current) =>
          current.map((message) =>
            message.id === id ? { ...message, streaming: false, text: fullText } : message,
          ),
        )
        setAgentState(null)
      }
    }, 45)
  }

  function sendMessage() {
    const text = draft.trim()
    if (!text || agentState === 'talking' || agentState === 'thinking') return

    setDraft('')
    setMessages((current) => [
      ...current,
      { id: `u-${Date.now()}`, role: 'user', text },
    ])
    setAgentState('thinking')

    window.setTimeout(() => {
      streamAssistant(FALLBACK_REPLY)
    }, 550)
  }

  return (
    <section className="ws-panel ws-chat" aria-labelledby="chat-panel-title">
      <div className="ws-chat__top">
        <header className="ws-panel__head agent-head">
          <div className="agent-head__title">
            <h2 id="chat-panel-title">Asystent AI</h2>
            <p className="ws-panel__meta">
              {agentState === 'talking'
                ? 'Mówi…'
                : agentState === 'thinking'
                  ? 'Myśli…'
                  : agentState === 'listening'
                    ? 'Słucha…'
                    : 'Gotowy'}
            </p>
          </div>
          <div className="agent-orb-wrap" aria-hidden="true">
            <Orb agentState={agentState} colors={['#176b4a', '#d49a46']} />
          </div>
        </header>

        <div className="ws-chat__messages agent-thread" aria-live="polite" ref={listRef}>
          {messages.map((message) => (
            <Message key={message.id} from={message.role}>
              <MessageContent>
                <Response>{message.text}</Response>
              </MessageContent>
              {message.role === 'assistant' && (
                <div className="agent-avatar">
                  <Orb
                    className="agent-avatar__orb"
                    agentState={message.streaming ? 'talking' : null}
                    colors={['#19372b', '#176b4a']}
                  />
                </div>
              )}
            </Message>
          ))}
          {messages.length === 1 && (
            <div className="assistant-suggestions" role="group" aria-label="Przykładowe pytania">
              <p>Możesz zapytać na przykład:</p>
              <div className="assistant-suggestions__list">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    className="assistant-suggestions__button"
                    key={prompt}
                    type="button"
                    onClick={() => {
                      setDraft(prompt)
                      composerRef.current?.focus()
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <form
          className="ws-chat__composer agent-composer"
          onSubmit={(event) => {
            event.preventDefault()
            sendMessage()
          }}
        >
          <label className="sr-only" htmlFor="chat-input">
            Wiadomość do asystenta
          </label>
          <textarea
            ref={composerRef}
            id="chat-input"
            rows={2}
            placeholder="Napisz, czego szukasz…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={() => {
              if (!agentState) setAgentState('listening')
            }}
            onBlur={() => {
              if (agentState === 'listening') setAgentState(null)
            }}
          />
          <button
            type="submit"
            className="btn btn--primary"
            disabled={agentState === 'talking' || agentState === 'thinking'}
          >
            Wyślij
          </button>
        </form>
      </div>

      {!hideMap && (
        <div className="ws-chat__map">
          <RangeMap events={DEMO_EVENTS} />
        </div>
      )}
    </section>
  )
}
