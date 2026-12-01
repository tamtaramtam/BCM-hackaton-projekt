import { useEffect, useId, useRef, useState } from 'react'
import { shiftIsoDate, toLocalIsoDate } from '../../api'
import { parseHm } from '../../lib/rebuildPlanTimeline'
import { dateLong, dayLabel } from '../../lib/text'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { StartPointPicker } from './StartPointPicker'

const BUDGETS: Array<{ value: string; label: string }> = [
  { value: 'none', label: 'bez limitu' },
  { value: '0', label: 'tylko za darmo' },
  { value: '20', label: 'do 20 zł' },
  { value: '50', label: 'do 50 zł' },
  { value: '100', label: 'do 100 zł' },
]

type ContextFieldsProps = {
  /** inline = jedno zdanie w pasku (komputer); stacked = formularz w arkuszu (telefon) */
  layout: 'inline' | 'stacked'
}

/** Pola „Twojego wolnego czasu”: dzień, godziny, start, budżet. */
export function ContextFields({ layout }: ContextFieldsProps) {
  const { freeTime, setFreeTime } = useDayPlanner()
  const ids = { day: useId(), from: useId(), to: useId(), budget: useId(), other: useId() }
  const today = toLocalIsoDate()
  const quickDays = Array.from({ length: 7 }, (_, index) => shiftIsoDate(today, index))
  const isQuickDay = quickDays.includes(freeTime.date)
  const [otherDay, setOtherDay] = useState(!isQuickDay)
  const otherMode = otherDay || !isQuickDay
  const [timeError, setTimeError] = useState<string | null>(null)
  const [startOpen, setStartOpen] = useState(false)
  const startRef = useRef<HTMLDivElement | null>(null)

  // Popover startu: zamknij po kliknięciu obok albo Esc (tylko w pasku na komputerze)
  useEffect(() => {
    if (!startOpen || layout !== 'inline') return
    function onDown(event: MouseEvent) {
      if (startRef.current && !startRef.current.contains(event.target as Node)) setStartOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setStartOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [startOpen, layout])

  function changeTime(field: 'timeFrom' | 'timeTo', value: string) {
    if (!value) return
    const from = parseHm(field === 'timeFrom' ? value : freeTime.timeFrom)
    const to = parseHm(field === 'timeTo' ? value : freeTime.timeTo)
    if (from != null && to != null && to <= from) {
      setTimeError('Koniec musi być później niż początek.')
      return
    }
    setTimeError(null)
    setFreeTime({ [field]: value })
  }

  const budgetValue = freeTime.budget == null ? 'none' : String(freeTime.budget)
  const budgetOptions = BUDGETS.some((option) => option.value === budgetValue)
    ? BUDGETS
    : [...BUDGETS, { value: budgetValue, label: `do ${budgetValue} zł` }]

  return (
    <div className={`ctx-fields ctx-fields--${layout}`}>
      <div className="ctx-field ctx-field--day">
        <label htmlFor={ids.day}>{layout === 'inline' ? 'Mam wolne' : 'Dzień'}</label>
        <select
          id={ids.day}
          value={otherMode ? 'other' : freeTime.date}
          onChange={(event) => {
            if (event.target.value === 'other') {
              setOtherDay(true)
              return
            }
            if (setFreeTime({ date: event.target.value })) setOtherDay(false)
          }}
        >
          {quickDays.map((day, index) => (
            <option key={day} value={day}>
              {index < 2 ? `${dayLabel(day, today)}, ${dateLong(day)}` : dateLong(day)}
            </option>
          ))}
          <option value="other">Inny dzień…</option>
        </select>
        {otherMode && (
          <>
            <label className="sr-only" htmlFor={ids.other}>
              Wybierz dzień
            </label>
            <input
              id={ids.other}
              type="date"
              min={today}
              value={freeTime.date}
              onChange={(event) => {
                if (event.target.value) setFreeTime({ date: event.target.value })
              }}
            />
          </>
        )}
      </div>

      <div className="ctx-field ctx-field--time">
        <label htmlFor={ids.from}>{layout === 'inline' ? 'od' : 'Od'}</label>
        <input
          id={ids.from}
          type="time"
          step={900}
          value={freeTime.timeFrom}
          onChange={(event) => changeTime('timeFrom', event.target.value)}
        />
        <label htmlFor={ids.to}>{layout === 'inline' ? 'do' : 'Do'}</label>
        <input
          id={ids.to}
          type="time"
          step={900}
          value={freeTime.timeTo}
          onChange={(event) => changeTime('timeTo', event.target.value)}
        />
      </div>

      <div className="ctx-field ctx-field--start" ref={startRef}>
        <span className="ctx-field__label" id={`${ids.day}-start`}>
          {layout === 'inline' ? 'ruszam z' : 'Skąd ruszasz'}
        </span>
        <button
          type="button"
          className="ctx-start-btn"
          aria-expanded={startOpen}
          aria-describedby={`${ids.day}-start`}
          onClick={() => setStartOpen((open) => !open)}
        >
          {freeTime.start.name}
        </button>
        {startOpen && (
          <div className={layout === 'inline' ? 'ctx-popover' : 'ctx-inline-picker'}>
            <StartPointPicker
              value={freeTime.start}
              onChange={(start) => setFreeTime({ start })}
              onDone={() => setStartOpen(false)}
            />
          </div>
        )}
      </div>

      <div className="ctx-field ctx-field--budget">
        <label htmlFor={ids.budget}>{layout === 'inline' ? 'budżet' : 'Budżet na cały plan'}</label>
        <select
          id={ids.budget}
          value={budgetValue}
          onChange={(event) =>
            setFreeTime({ budget: event.target.value === 'none' ? null : Number(event.target.value) })
          }
        >
          {budgetOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {timeError && (
        <p className="ctx-error" role="alert">
          {timeError}
        </p>
      )}
    </div>
  )
}
