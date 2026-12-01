import { parseHm } from '../../lib/rebuildPlanTimeline'
import type { FreeTime, WeatherState } from '../../lib/dayPlanner/types'
import type { WeatherPeriod } from '../../types/dayPlan'

function overlapping(periods: WeatherPeriod[] | undefined, from: number, to: number): WeatherPeriod[] {
  return (periods ?? []).filter((period) => {
    const start = parseHm(period.from) ?? 0
    const end = parseHm(period.to) ?? 24 * 60
    return start < to && end > from
  })
}

/** Prognoza dla okna wolnego czasu — tylko z WeatherAPI; gdy brak, mówimy to wprost. */
export function WeatherPill({ weather, freeTime }: { weather: WeatherState; freeTime: FreeTime }) {
  const forecast = weather.forecast?.date === freeTime.date ? weather.forecast : null

  if (!forecast) {
    if (weather.status === 'loading' || weather.status === 'idle') {
      return <p className="weather-pill weather-pill--muted">Sprawdzam prognozę…</p>
    }
    return <p className="weather-pill weather-pill--muted">Prognoza pogody: brak danych</p>
  }
  if (!forecast.available) {
    return (
      <p className="weather-pill weather-pill--muted" title={forecast.reason ?? undefined}>
        Prognoza: brak danych na ten dzień (dostępna do 3 dni naprzód)
      </p>
    )
  }

  const from = parseHm(freeTime.timeFrom) ?? 0
  const to = parseHm(freeTime.timeTo) ?? 24 * 60
  const hours = (forecast.hours ?? []).filter((hour) => {
    const h = parseHm(hour.hour) ?? 0
    return h + 60 > from && h < to
  })
  const temps = hours.map((hour) => hour.temp_c).filter((t): t is number => t != null)
  const tempLabel =
    temps.length > 0
      ? Math.round(Math.min(...temps)) === Math.round(Math.max(...temps))
        ? `${Math.round(temps[0])}°C`
        : `${Math.round(Math.min(...temps))}–${Math.round(Math.max(...temps))}°C`
      : null

  const bad = overlapping(forecast.bad_weather_periods, from, to)
  if (bad.length === 0) {
    return (
      <p className="weather-pill weather-pill--fine">
        <span className="weather-pill__icon weather-pill__icon--sun" aria-hidden="true" />
        Bez opadów w Twoim czasie{tempLabel ? `, ${tempLabel}` : ''}
      </p>
    )
  }

  const snow = overlapping(forecast.snow_periods, from, to).length > 0
  const rain = overlapping(forecast.rain_periods, from, to).length > 0
  const word = snow && rain ? 'Deszcz ze śniegiem' : snow ? 'Śnieg' : 'Deszcz'
  const when = bad.map((period) => `${period.from}–${period.to}`).join(', ')
  return (
    <p className="weather-pill weather-pill--wet">
      <span className="weather-pill__icon weather-pill__icon--rain" aria-hidden="true" />
      {word} {when}
      {tempLabel ? `, ${tempLabel}` : ''}. Plan wybierze miejsca pod dachem.
    </p>
  )
}
