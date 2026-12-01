import { useEffect, useRef, useState } from 'react'
import { fetchPlan, toLocalIsoDate } from '../../api'
import { Message, MessageContent } from '../agent/Message'
import { Orb, type AgentState } from '../agent/Orb'
import { Response } from '../agent/Response'
import type { PlanItem, PlanStop } from '../../types/dayPlan'
import type { MapRange } from '../../types/mapRange'
import { RangeMap } from './RangeMap'

type ChatMessage = {
  id: string
  role: 'assistant' | 'user'
  text: string
  streaming?: boolean
}

const WELCOME =
  'Dzień dobry! Pomogę zaplanować wolny czas w Gdańsku. Napisz „ułóż plan” albo kliknij przycisk poniżej — ułożę dzień z dojazdem tramwajem i autobusem.'

const FALLBACK_REPLY =
  'Na razie umiem **ułożyć plan dnia** — kliknij przycisk poniżej albo napisz „ułóż plan”.\n\nRozmowa głosowa i odpowiedzi na inne pytania będą dostępne wkrótce.'

function tokenize(text: string): string[] {
  return text.split(/(\s+)/).filter((part) => part.length > 0)
}

function wantsPlan(text: string): boolean {
  return /plan|ułóż|uloz|zaplanuj|co robić|co robic|dziś|dzis/i.test(text)
}

type AutoPlanPayload = {
  stops: PlanStop[]
  items: PlanItem[]
  warnings: string[]
  summary: string
  date: string
  start: { lat: number; lon: number; name: string }
}

type AiChatPanelProps = {
  mapRange: MapRange
  onMapRangeChange: (next: MapRange) => void
  planDate?: string
  onAutoPlan?: (payload: AutoPlanPayload) => void
}

export function AiChatPanel({
  mapRange,
  onMapRangeChange,
  planDate,
  onAutoPlan,
}: AiChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', role: 'assistant', text: WELCOME },
  ])
  const [draft, setDraft] = useState('')
  const [agentState, setAgentState] = useState<AgentState>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const streamTimer = useRef<number | null>(null)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, agentState])

  useEffect(() => {
    return () => {
      if (streamTimer.current) window.clearInterval(streamTimer.current)
    }
  }, [])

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

  async function runAutoPlan() {
    if (!onAutoPlan) {
      streamAssistant('Panel planu nie jest podłączony.')
      return
    }

    setAgentState('thinking')
    const date = planDate || toLocalIsoDate()
    try {
      const response = await fetchPlan({
        start: {
          lat: mapRange.lat,
          lon: mapRange.lon,
          name: mapRange.label || 'Twoja lokalizacja',
        },
        date,
        time_from: '10:00',
        time_to: '22:00',
        include_attractions: true,
        max_items: 4,
        weather_aware: true,
      })

      const stops: PlanStop[] = []
      for (const item of response.items) {
        if (item.kind === 'event') {
          const lat = item.event.location.latitude
          const lon = item.event.location.longitude
          if (lat == null || lon == null) continue
          stops.push({
            key: `event:${item.event.id}`,
            kind: 'event',
            refId: item.event.id,
            title: item.event.title,
            lat,
            lon,
            preferredStart: item.start,
            visitMinutes: 90,
            event: item.event,
          })
        }
        if (item.kind === 'attraction') {
          stops.push({
            key: `attraction:${item.attraction.id}`,
            kind: 'attraction',
            refId: item.attraction.id,
            title: item.attraction.name,
            lat: item.attraction.latitude,
            lon: item.attraction.longitude,
            preferredStart: item.start,
            visitMinutes: item.attraction.visit_minutes ?? 60,
            attraction: item.attraction,
          })
        }
      }

      onAutoPlan({
        stops,
        items: response.items,
        warnings: response.warnings ?? [],
        summary: response.summary,
        date: response.date,
        start: {
          lat: response.start.lat,
          lon: response.start.lon,
          name: response.start.name || mapRange.label,
        },
      })

      const count = response.totals?.events ?? stops.length
      const travel = response.totals?.travel_min ?? 0
      streamAssistant(
        `Gotowe — plan na **${response.date}** ma **${count}** ${count === 1 ? 'punkt' : count < 5 && count > 1 ? 'punkty' : 'punktów'}, dojazdy łącznie ok. **${travel} min**.\n\n${response.summary}\n\nSzczegóły i mapa trasy są w zakładce **Plan dnia**.`,
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Błąd planu'
      streamAssistant(`Nie udało się ułożyć planu: ${message}`)
    }
  }

  function sendMessage() {
    const text = draft.trim()
    if (!text || agentState === 'talking' || agentState === 'thinking') return

    setDraft('')
    setMessages((current) => [
      ...current,
      { id: `u-${Date.now()}`, role: 'user', text },
    ])

    if (wantsPlan(text) && onAutoPlan) {
      void runAutoPlan()
      return
    }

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
            <h2 id="chat-panel-title">Asystent</h2>
            <p className="ws-panel__meta">
              {agentState === 'talking'
                ? 'Mówi…'
                : agentState === 'thinking'
                  ? 'Myśli…'
                  : agentState === 'listening'
                    ? 'Słucha…'
                    : 'Gotowy do pomocy'}
            </p>
          </div>
          <div className="agent-orb-wrap" aria-hidden="true">
            <Orb agentState={agentState} colors={['#b4232c', '#e7a93b']} />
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
                    colors={['#14303a', '#b4232c']}
                  />
                </div>
              )}
            </Message>
          ))}
        </div>

        <div className="ws-chat__plan-actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={agentState === 'talking' || agentState === 'thinking' || !onAutoPlan}
            onClick={() => {
              setMessages((current) => [
                ...current,
                { id: `u-${Date.now()}`, role: 'user', text: 'Ułóż mi plan dnia' },
              ])
              void runAutoPlan()
            }}
          >
            Ułóż plan dnia
          </button>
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
            id="chat-input"
            rows={2}
            placeholder="Np. „ułóż plan na popołudnie”"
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

      <div className="ws-chat__map">
        <h3 className="ws-chat__map-title">Skąd startujesz i jak daleko szukać</h3>
        <RangeMap value={mapRange} onChange={onMapRangeChange} />
      </div>
    </section>
  )
}
