import { useEffect, useState } from 'react'
import { parseHm } from './rebuildPlanTimeline'

type Range = { from: string; to: string }

/**
 * Godziny „od–do” z roboczą kopią w polach. Przeglądarka przy wpisywaniu podaje wartości
 * pośrednie (np. „02:23” zanim wpiszesz „22”), więc pola NIE cofamy przy niepoprawnym zakresie:
 * pokazujemy komunikat, a plan używa ostatnich poprawnych godzin, dopóki zakres nie będzie dobry.
 */
export function useTimeRangeDraft(applied: Range, apply: (range: Range) => void) {
  const [draft, setDraft] = useState<Range>(applied)
  const [error, setError] = useState<string | null>(null)

  // Zmiana z zewnątrz (preset godzin, asystent) — pola pokazują nowe wartości.
  useEffect(() => {
    setDraft({ from: applied.from, to: applied.to })
    setError(null)
  }, [applied.from, applied.to])

  function change(field: keyof Range, value: string) {
    const next = { ...draft, [field]: value }
    setDraft(next)
    const from = parseHm(next.from)
    const to = parseHm(next.to)
    if (!next.from || !next.to || from == null || to == null) return // pole w trakcie wpisywania
    if (to <= from) {
      setError(
        `Koniec musi być później niż początek. Plan liczy na razie ${applied.from}–${applied.to}.`,
      )
      return
    }
    setError(null)
    if (next.from !== applied.from || next.to !== applied.to) apply(next)
  }

  return { draft, error, change }
}
