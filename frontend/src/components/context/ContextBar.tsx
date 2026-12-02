import { useEffect, useRef, useState } from 'react'
import { useAccessibilityDisplay } from '../../context/accessibilityDisplay'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { dateLong, dayLabel } from '../../lib/text'
import { Sheet } from '../ui/Sheet'
import { ContextFields } from './ContextFields'
import { WeatherPill } from './WeatherPill'

function budgetText(budget: number | null): string | null {
  if (budget == null) return null
  return budget === 0 ? 'za darmo' : `do ${budget} zł`
}

/** Pasek „Twój wolny czas” na komputerze: całe pytanie w jednym zdaniu. */
export function ContextBar() {
  const { freeTime, weather } = useDayPlanner()
  const barRef = useRef<HTMLElement | null>(null)

  // wysokość paska → zmienna CSS, żeby przyklejony panel planu nie chował się pod nim
  useEffect(() => {
    const node = barRef.current
    if (!node) return
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--ctx-h', `${node.offsetHeight}px`)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <section className="ctx-bar" aria-label="Twój wolny czas" ref={barRef}>
      <div className="ctx-bar__inner">
        <ContextFields layout="inline" showStart={false} />
        <WeatherPill weather={weather} freeTime={freeTime} />
      </div>
    </section>
  )
}

/** Na telefonie: krótkie podsumowanie, które otwiera arkusz z polami. */
export function ContextSummary({ onOpenAccessibility }: { onOpenAccessibility?: () => void }) {
  const { freeTime, weather } = useDayPlanner()
  const { setSimplified } = useAccessibilityDisplay()
  const [open, setOpen] = useState(false)
  const day = dayLabel(freeTime.date)
  const budget = budgetText(freeTime.budget)

  return (
    <section className="ctx-summary" aria-label="Twój wolny czas">
      <button type="button" className="ctx-summary__btn" onClick={() => setOpen(true)}>
        <span className="ctx-summary__main">
          {day === 'Dziś' || day === 'Jutro' ? day : dateLong(freeTime.date)}, {freeTime.timeFrom}–
          {freeTime.timeTo}
        </span>
        <span className="ctx-summary__sub">
          z: {freeTime.start.name}
          {budget ? `, ${budget}` : ''}
        </span>
        <span className="ctx-summary__edit">Zmień</span>
      </button>
      <div className="ctx-summary__row">
        <WeatherPill weather={weather} freeTime={freeTime} />
        <div className="a11y-active-bar__actions">
          <button
            type="button"
            className="link-button ctx-summary__a11y"
            onClick={() => setSimplified(true)}
          >
            Tryb uproszczony
          </button>
          {onOpenAccessibility && (
            <button type="button" className="link-button ctx-summary__a11y" onClick={onOpenAccessibility}>
              Dostępność
            </button>
          )}
        </div>
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Twój wolny czas"
        variant="bottom"
        footer={
          <button type="button" className="btn btn--primary" onClick={() => setOpen(false)}>
            Pokaż propozycje
          </button>
        }
      >
        <ContextFields layout="stacked" />
      </Sheet>
    </section>
  )
}
