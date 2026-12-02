import { useEffect, useId, useRef, useState } from 'react'
import { COMMAND_HELP, parseCommand } from '../../lib/dayPlanner/commands'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { useModifiers } from '../../lib/dayPlanner/useModifiers'
import { countLabel } from '../../lib/text'
import type { DayPlanResponse, ModifierId } from '../../types/dayPlan'
import { Message, MessageContent } from '../agent/Message'
import { Orb, type AgentState } from '../agent/Orb'
import { Response } from '../agent/Response'
import { Sheet } from '../ui/Sheet'
import { ElevenLabsAssistant } from '../workspace/ElevenLabsAssistant'

type ChatMessage = { id: string; role: 'assistant' | 'user'; text: string; streaming?: boolean }

const WELCOME =
  'Dzień dobry! Ułożę plan na Twój wolny czas i zmienię go na polecenie. Napisz na przykład „ułóż plan”, „coś bliżej” albo „bez wieczoru”.'

const QUICK = ['Ułóż plan', 'Coś bliżej', 'Bez wieczoru', 'Pod dachem', 'Taniej', 'Cofnij']

type AssistantDrawerProps = { open: boolean; onClose: () => void }

/** Asystent w szufladzie: polecenia tekstowe zamieniane na zmiany planu (bez modelu językowego). */
export function AssistantDrawer({ open, onClose }: AssistantDrawerProps) {
  const { plan, actions } = useDayPlanner()
  const modifiers = useModifiers()
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', role: 'assistant', text: WELCOME },
  ])
  const [draft, setDraft] = useState('')
  const [agentState, setAgentState] = useState<AgentState>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const streamTimer = useRef<number | null>(null)
  const inputId = useId()

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, open])

  useEffect(
    () => () => {
      if (streamTimer.current) window.clearInterval(streamTimer.current)
    },
    [],
  )

  function say(text: string) {
    if (streamTimer.current) window.clearInterval(streamTimer.current)
    const id = `a-${Date.now()}`
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setMessages((current) => [...current, { id, role: 'assistant', text }])
      setAgentState(null)
      return
    }
    const tokens = text.split(/(\s+)/).filter(Boolean)
    let index = 0
    setAgentState('talking')
    setMessages((current) => [...current, { id, role: 'assistant', text: '​', streaming: true }])
    streamTimer.current = window.setInterval(() => {
      index += 2
      const done = index >= tokens.length
      setMessages((current) =>
        current.map((message) =>
          message.id === id
            ? { ...message, text: done ? text : tokens.slice(0, index).join(''), streaming: !done }
            : message,
        ),
      )
      if (done) {
        if (streamTimer.current) window.clearInterval(streamTimer.current)
        streamTimer.current = null
        setAgentState(null)
      }
    }, 40)
  }

  function labelOf(id: ModifierId): string {
    return modifiers.find((modifier) => modifier.id === id)?.label ?? id
  }

  function planReply(response: DayPlanResponse | null, lead: string): string {
    if (!response) {
      return 'Nie udało się zmienić planu — szczegóły są w panelu planu. Spróbuj jeszcze raz za chwilę.'
    }
    const count = response.items.filter((item) => item.kind === 'event' || item.kind === 'attraction').length
    if (count === 0) {
      return `${lead} Nic nie pasuje do tych ustawień. Spróbuj szerszego okna godzin albo cofnij zmianę.`
    }
    const travel = response.totals?.travel_min ?? 0
    return `${lead} Plan ma **${countLabel(count, 'punkt', 'punkty', 'punktów')}**, dojazdy łącznie ok. **${travel} min**.\n\n${response.summary}`
  }

  async function handle(text: string) {
    const command = parseCommand(text)
    switch (command.kind) {
      case 'autoplan': {
        setAgentState('thinking')
        const response = plan.stops.length > 0 ? await actions.replan() : await actions.autoPlan()
        say(planReply(response, 'Gotowe.'))
        return
      }
      case 'modifiers': {
        setAgentState('thinking')
        const next = [...new Set([...plan.modifiers, ...command.ids])]
        const labels = command.ids.map(labelOf).join(', ')
        const response = await actions.setModifiers(next, `Plan zmieniony: ${labels}`)
        say(planReply(response, `Zmieniam plan: ${labels}.`))
        return
      }
      case 'undo':
        if (plan.undo) {
          actions.undo()
          say('Przywróciłem poprzedni plan.')
        } else {
          say('Nie ma czego cofnąć.')
        }
        return
      case 'clear':
        actions.clear()
        say('Wyczyściłem plan. Napisz „ułóż plan”, żeby zacząć od nowa — możesz też cofnąć tę zmianę.')
        return
      case 'help':
        say(COMMAND_HELP)
        return
      default:
        say(`Tego jeszcze nie rozumiem. ${COMMAND_HELP}`)
    }
  }

  function send(text: string) {
    const value = text.trim()
    if (!value || agentState === 'talking' || agentState === 'thinking') return
    setDraft('')
    setMessages((current) => [...current, { id: `u-${Date.now()}`, role: 'user', text: value }])
    void handle(value)
  }

  const busy = agentState === 'talking' || agentState === 'thinking' || plan.status === 'loading'

  return (
    <Sheet open={open} onClose={onClose} title="Asystent" variant="auto" size="full" className="assistant">
      <div className="assistant__status">
        <span className="assistant__orb">
          <Orb agentState={agentState} colors={['#c8102e', '#d4a017']} />
        </span>
        <span aria-live="polite">
          {agentState === 'thinking' ? 'Układam…' : agentState === 'talking' ? 'Odpowiadam…' : 'Gotowy do pomocy'}
        </span>
      </div>

      <div className="assistant__thread" ref={listRef}>
        {messages.map((message) => (
          <Message key={message.id} from={message.role}>
            <MessageContent>
              <Response>{message.text}</Response>
            </MessageContent>
          </Message>
        ))}
      </div>

      <div className="assistant__quick chip-row" role="group" aria-label="Szybkie polecenia">
        {QUICK.map((label) => (
          <button key={label} type="button" className="chip" disabled={busy} onClick={() => send(label)}>
            {label}
          </button>
        ))}
      </div>

      <ElevenLabsAssistant />

      <form
        className="assistant__composer"
        onSubmit={(event) => {
          event.preventDefault()
          send(draft)
        }}
      >
        <label className="sr-only" htmlFor={inputId}>
          Polecenie dla asystenta
        </label>
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          placeholder="Np. coś bliżej, bez wieczoru"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="btn btn--primary" disabled={busy || !draft.trim()}>
          Wyślij
        </button>
      </form>
    </Sheet>
  )
}
