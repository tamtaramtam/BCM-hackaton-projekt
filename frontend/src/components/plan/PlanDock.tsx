import { useEffect, useState } from 'react'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { countLabel } from '../../lib/text'
import { Orb } from '../agent/Orb'

type PlanDockProps = {
  onOpenPlan: () => void
  onOpenAssistant: () => void
}

/** Dolny pasek na telefonie: mini-linia planu (otwiera plan) i przycisk asystenta. */
export function PlanDock({ onOpenPlan, onOpenAssistant }: PlanDockProps) {
  const { plan, actions } = useDayPlanner()
  const busy = plan.status === 'loading'
  const count = plan.stops.length
  const stopItems = plan.items.filter((item) => item.kind === 'event' || item.kind === 'attraction')
  const first = stopItems[0]
  const last = stopItems[stopItems.length - 1]
  const [flash, setFlash] = useState<string | null>(null)

  // krótki komunikat po zmianie planu (np. „Dodano …”)
  useEffect(() => {
    if (!plan.lastChange) return
    const show = window.setTimeout(() => setFlash(plan.lastChange), 0)
    const hide = window.setTimeout(() => setFlash(null), 2600)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [plan.lastChange, plan.stops])

  return (
    <div className="dock" role="region" aria-label="Twój plan i asystent">
      {flash && (
        <p className="dock__flash" aria-hidden="true">
          {flash}
        </p>
      )}
      {count === 0 ? (
        <button
          type="button"
          className="dock__plan dock__plan--empty"
          disabled={busy}
          onClick={() => void actions.autoPlan().then(onOpenPlan)}
        >
          <span className="dock__title">{busy ? 'Układam plan…' : 'Ułóż plan za mnie'}</span>
          <span className="dock__sub">albo dodawaj propozycje przyciskiem +</span>
        </button>
      ) : (
        <button type="button" className="dock__plan" onClick={onOpenPlan}>
          <span className="dock__line" aria-hidden="true">
            {plan.stops.slice(0, 5).map((stop) => (
              <span key={stop.key} className={`dock__dot dock__dot--${stop.kind}`} />
            ))}
          </span>
          <span className="dock__text">
            <span className="dock__title">
              Twój plan: {countLabel(count, 'punkt', 'punkty', 'punktów')}
            </span>
            <span className="dock__sub">
              {busy
                ? 'przeliczam…'
                : first && last && (first.kind === 'event' || first.kind === 'attraction') &&
                    (last.kind === 'event' || last.kind === 'attraction')
                  ? `${first.start}–${last.end}`
                  : 'pokaż szczegóły'}
            </span>
          </span>
          <span className="dock__chevron" aria-hidden="true" />
        </button>
      )}
      <button type="button" className="dock__assistant" onClick={onOpenAssistant} aria-label="Asystent">
        <span className="dock__orb">
          <Orb agentState={null} colors={['#b4232c', '#e7a93b']} />
        </span>
        <span className="dock__assistant-label">Asystent</span>
      </button>
    </div>
  )
}
