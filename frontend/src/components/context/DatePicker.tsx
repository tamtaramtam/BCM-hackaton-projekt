import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { shiftIsoDate, toLocalIsoDate } from '../../api'

const WEEKDAYS = ['pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'nd']

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number)
  const date = new Date(y, m - 1 + delta, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

/** Dni do pokazania w siatce miesiąca (od poniedziałku), puste pola = null. */
function monthCells(key: string): (string | null)[] {
  const [y, m] = key.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const offset = (first.getDay() + 6) % 7
  const days = new Date(y, m, 0).getDate()
  const cells: (string | null)[] = Array.from({ length: offset }, () => null)
  for (let day = 1; day <= days; day += 1) {
    cells.push(`${key}-${String(day).padStart(2, '0')}`)
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function monthTitle(key: string): string {
  const [y, m] = key.split('-').map(Number)
  const name = new Date(y, m - 1, 1).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })
  return name.charAt(0).toUpperCase() + name.slice(1)
}

function buttonLabel(iso: string): string {
  return parseIso(iso).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'long' })
}

type DatePickerProps = {
  id?: string
  value: string
  min: string
  max: string
  onChange: (iso: string) => void
}

/** Wybór dnia w stylu strony (zamiast systemowego kalendarza przeglądarki). */
export function DatePicker({ id, value, min, max, onChange }: DatePickerProps) {
  const today = toLocalIsoDate()
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => monthKey(value))
  const [focusDay, setFocusDay] = useState(value)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const titleId = useId()

  const cells = useMemo(() => monthCells(month), [month])
  const canPrev = month > monthKey(min)
  const canNext = month < monthKey(max)

  useEffect(() => {
    if (!open) return
    function onDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Fokus na wybranym / aktywnym dniu po otwarciu i przy nawigacji strzałkami.
  useEffect(() => {
    if (!open) return
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focusDay}"]`)?.focus()
  }, [open, focusDay, month])

  function toggle() {
    if (!open) {
      setMonth(monthKey(value))
      setFocusDay(value)
    }
    setOpen((current) => !current)
  }

  function pick(iso: string) {
    onChange(iso)
    setOpen(false)
  }

  function moveFocus(days: number) {
    const next = shiftIsoDate(focusDay, days)
    if (next < min || next > max) return
    setFocusDay(next)
    setMonth(monthKey(next))
  }

  function onGridKey(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (event.key in moves) {
      event.preventDefault()
      moveFocus(moves[event.key])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      rootRef.current?.querySelector<HTMLButtonElement>('.date-picker__btn')?.focus()
    }
  }

  return (
    <div className="date-picker" ref={rootRef}>
      <button
        id={id}
        type="button"
        className="date-picker__btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="date-picker__icon" aria-hidden="true" />
        {buttonLabel(value)}
      </button>

      {open && (
        <div className="date-picker__pop" role="dialog" aria-labelledby={titleId}>
          <div className="date-picker__head">
            <button
              type="button"
              className="date-picker__nav"
              onClick={() => setMonth(shiftMonth(month, -1))}
              disabled={!canPrev}
              aria-label="Poprzedni miesiąc"
            >
              ‹
            </button>
            <p id={titleId} className="date-picker__title">
              {monthTitle(month)}
            </p>
            <button
              type="button"
              className="date-picker__nav"
              onClick={() => setMonth(shiftMonth(month, 1))}
              disabled={!canNext}
              aria-label="Następny miesiąc"
            >
              ›
            </button>
          </div>

          <div className="date-picker__grid" role="grid" ref={gridRef} onKeyDown={onGridKey}>
            {WEEKDAYS.map((day) => (
              <span key={day} className="date-picker__wd" role="columnheader">
                {day}
              </span>
            ))}
            {cells.map((iso, index) =>
              iso ? (
                <button
                  key={iso}
                  type="button"
                  data-day={iso}
                  className={[
                    'date-picker__day',
                    iso === value ? 'is-selected' : '',
                    iso === today ? 'is-today' : '',
                  ].join(' ')}
                  disabled={iso < min || iso > max}
                  tabIndex={iso === focusDay ? 0 : -1}
                  aria-pressed={iso === value}
                  aria-label={parseIso(iso).toLocaleDateString('pl-PL', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                  onClick={() => pick(iso)}
                >
                  {Number(iso.slice(8))}
                </button>
              ) : (
                <span key={`empty-${index}`} aria-hidden="true" />
              ),
            )}
          </div>

          <div className="date-picker__quick">
            <button type="button" onClick={() => pick(today)}>
              Dziś
            </button>
            <button type="button" onClick={() => pick(shiftIsoDate(today, 1))}>
              Jutro
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
