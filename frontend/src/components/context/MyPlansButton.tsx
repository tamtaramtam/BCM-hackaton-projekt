import { useEffect, useRef, useState } from 'react'
import { toLocalIsoDate } from '../../api'
import { dayLabel, noun } from '../../lib/text'
import { useLanguage } from '../../context/language'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'

/** Lista zapisanych dni, otwierana obok kalendarza. */
export function MyPlansButton() {
  const { savedDays, freeTime, setFreeTime } = useDayPlanner()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const today = toLocalIsoDate()

  useEffect(() => {
    if (!open) return
    function onDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="ctx-plans" ref={rootRef}>
      <button
        type="button"
        className="ctx-plans-btn"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {t('myPlans')}
        {savedDays.length > 0 && <span className="ctx-plans-btn__count">{savedDays.length}</span>}
      </button>
      {open && (
        <div className="ctx-plans-menu" role="menu">
          {savedDays.length === 0 ? (
            <p className="ctx-plans-empty">{t('noSavedDays')}</p>
          ) : (
            savedDays.map((day) => {
              const current = day.date === freeTime.date
              return (
                <button
                  key={day.date}
                  type="button"
                  role="menuitem"
                  className={`ctx-plans-item${current ? ' is-current' : ''}`}
                  onClick={() => {
                    setOpen(false)
                    if (!current) setFreeTime({ date: day.date })
                  }}
                >
                  <span className="ctx-plans-item__day">{dayLabel(day.date, today)}</span>
                  <span className="ctx-plans-item__meta">
                    {day.timeFrom}–{day.timeTo}
                    {' · '}
                    {noun(day.stops.length, 'point')}
                  </span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
