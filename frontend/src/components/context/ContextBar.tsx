import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../context/language'
import { tr } from '../../i18n/runtime'
import { effectiveTravelMode } from '../../lib/dayPlanner/travelMode'
import type { TravelMode } from '../../lib/dayPlanner/types'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { dayLabel } from '../../lib/text'
import { Sheet } from '../ui/Sheet'
import { ContextFields } from './ContextFields'
import { WeatherPill } from './WeatherPill'

const MODE_LABEL_KEY: Record<TravelMode, 'transit' | 'onFoot' | 'byBike' | 'byCar'> = {
  transit: 'transit',
  walk: 'onFoot',
  bike: 'byBike',
  car: 'byCar',
}

function budgetText(budget: number | null): string | null {
  if (budget == null) return null
  return budget === 0 ? tr('free') : tr('budgetUpTo', { amount: budget })
}

/** Pasek „Twój wolny czas” na komputerze: całe pytanie w jednym zdaniu. */
export function ContextBar() {
  const { freeTime, weather } = useDayPlanner()
  const { t } = useLanguage()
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
    <section className="ctx-bar" aria-label={t('freeTime')} ref={barRef} data-tour="freeTime">
      <div className="ctx-bar__inner">
        <ContextFields layout="inline" />
        <WeatherPill weather={weather} freeTime={freeTime} />
      </div>
    </section>
  )
}

/** Na telefonie: krótkie podsumowanie, które otwiera arkusz z polami. */
export function ContextSummary({ onOpenAccessibility }: { onOpenAccessibility?: () => void }) {
  const { freeTime, weather, profile } = useDayPlanner()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const day = dayLabel(freeTime.date)
  const budget = budgetText(freeTime.budget)
  const modeLabel = t(MODE_LABEL_KEY[effectiveTravelMode(freeTime, profile)])

  return (
    <section className="ctx-summary" aria-label={t('freeTime')}>
      <button type="button" className="ctx-summary__btn" onClick={() => setOpen(true)}>
        <span className="ctx-summary__main">
          {day}, {freeTime.timeFrom}–
          {freeTime.timeTo}
        </span>
        <span className="ctx-summary__sub">
          {t('fromPlace', { name: freeTime.start.name })}
          {`, ${modeLabel}`}
          {budget ? `, ${budget}` : ''}
        </span>
        <span className="ctx-summary__edit">{t('change')}</span>
      </button>
      <div className="ctx-summary__row">
        <WeatherPill weather={weather} freeTime={freeTime} />
        <div className="a11y-active-bar__actions">
          {onOpenAccessibility && (
            <button type="button" className="link-button ctx-summary__a11y" onClick={onOpenAccessibility}>
              {t('settings')}
            </button>
          )}
        </div>
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('freeTime')}
        variant="bottom"
        footer={
          <button type="button" className="btn btn--primary" onClick={() => setOpen(false)}>
            {t('showProposals')}
          </button>
        }
      >
        <ContextFields layout="stacked" />
      </Sheet>
    </section>
  )
}
