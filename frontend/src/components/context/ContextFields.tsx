import { useEffect, useId, useRef, useState } from 'react'
import { shiftIsoDate, toLocalIsoDate } from '../../api'
import { useTimeRangeDraft } from '../../lib/useTimeRangeDraft'
import { dayLabel } from '../../lib/text'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { DatePicker } from './DatePicker'
import { MyPlansButton } from './MyPlansButton'
import { StartPointPicker } from './StartPointPicker'

type ContextFieldsProps = {
  /** inline = jedno zdanie w pasku (komputer); stacked = formularz w arkuszu (telefon) */
  layout: 'inline' | 'stacked'
  /** Na komputerze punkt startu jest w wierszu filtrów propozycji (StartField). */
  showStart?: boolean
}

/** Pola „Twojego wolnego czasu”: dzień, godziny i start. Budżet jest w filtrach propozycji. */
export function ContextFields({ layout, showStart = true }: ContextFieldsProps) {
  const { freeTime, setFreeTime } = useDayPlanner()
  const ids = { day: useId(), from: useId(), to: useId() }
  const today = toLocalIsoDate()
  const time = useTimeRangeDraft(
    { from: freeTime.timeFrom, to: freeTime.timeTo },
    (range) => setFreeTime({ timeFrom: range.from, timeTo: range.to }),
  )

  return (
    <div className={`ctx-fields ctx-fields--${layout}`}>
      <div className="ctx-field ctx-field--day">
        <label htmlFor={ids.day}>{layout === 'inline' ? 'Mam wolne' : 'Dzień'}</label>
        <DatePicker
          id={ids.day}
          value={freeTime.date}
          min={today}
          max={shiftIsoDate(today, 90)}
          onChange={(value) => setFreeTime({ date: value < today ? today : value })}
        />
        <span className="ctx-day-name">{dayLabel(freeTime.date, today)}</span>
        <MyPlansButton />
      </div>

      <div className="ctx-field ctx-field--time">
        <label htmlFor={ids.from}>{layout === 'inline' ? 'od' : 'Od'}</label>
        <input
          id={ids.from}
          type="time"
          step={900}
          value={time.draft.from}
          aria-invalid={Boolean(time.error)}
          onChange={(event) => time.change('from', event.target.value)}
        />
        <label htmlFor={ids.to}>{layout === 'inline' ? 'do' : 'Do'}</label>
        <input
          id={ids.to}
          type="time"
          step={900}
          value={time.draft.to}
          title="Godzina końca: najpóźniej 23:59 (północ)"
          aria-invalid={Boolean(time.error)}
          onChange={(event) => time.change('to', event.target.value)}
        />
      </div>

      {showStart && <StartField layout={layout} />}

      {time.error && (
        <p className="ctx-error" role="alert">
          {time.error}
        </p>
      )}
      {!time.error && time.note && <p className="ctx-note">{time.note}</p>}
    </div>
  )
}

/** Punkt startu („ruszam z”) z wyskakującym wyborem. */
export function StartField({ layout }: { layout: 'inline' | 'stacked' }) {
  const { freeTime, setFreeTime } = useDayPlanner()
  const labelId = useId()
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

  return (
    <div className="ctx-field ctx-field--start" ref={startRef}>
      <span className="ctx-field__label" id={labelId}>
        {layout === 'inline' ? 'ruszam z' : 'Skąd ruszasz'}
      </span>
      <button
        type="button"
        className="ctx-start-btn"
        aria-expanded={startOpen}
        aria-describedby={labelId}
        title={freeTime.start.name}
        onClick={() => setStartOpen((open) => !open)}
      >
        <span className="ctx-start-btn__text">{freeTime.start.name}</span>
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
  )
}
