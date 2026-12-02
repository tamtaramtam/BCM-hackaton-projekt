import type { WeatherPeriod } from '../types/dayPlan'

/** „−2°C” z prawdziwym minusem (nie myślnikiem), żeby zakres nie mylił się z „-2-1”. */
export function formatTemp(value: number): string {
  const rounded = Math.round(value)
  return `${rounded < 0 ? '−' : ''}${Math.abs(rounded)}°C`
}

/** „−2°C” albo „od −2 do 1°C” — czytelny zakres temperatur. */
export function formatTempRange(temps: number[]): string | null {
  if (temps.length === 0) return null
  const min = Math.round(Math.min(...temps))
  const max = Math.round(Math.max(...temps))
  if (min === max) return formatTemp(min)
  return `od ${formatTemp(min).replace('°C', '')} do ${formatTemp(max)}`
}

/** Okres opadu po ludzku, z prawdziwym końcem po północy (pole `until` z backendu). */
export function formatPeriod(period: WeatherPeriod): string {
  if (period.until_next_day && period.until) {
    if (period.until === '00:00') return `od ${period.from} do północy`
    if (period.until === '23:59') return `od ${period.from} do końca jutrzejszego dnia`
    return `od ${period.from} do ${period.until} (jutro)`
  }
  if (period.to === '23:59') return `od ${period.from} do północy`
  return `${period.from}–${period.to}`
}
