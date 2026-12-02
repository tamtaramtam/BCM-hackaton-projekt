import { parseHm } from '../../lib/rebuildPlanTimeline'
import type { FreeTime, WeatherState } from '../../lib/dayPlanner/types'
import type { WeatherPeriod } from '../../types/dayPlan'
import { useLanguage } from '../../context/language'
import { formatTempRange } from '../../lib/weatherText'

function overlapping(periods: WeatherPeriod[] | undefined, from: number, to: number): WeatherPeriod[] {
  return (periods ?? []).filter((period) => {
    const start = parseHm(period.from) ?? 0
    const end = parseHm(period.to) ?? 24 * 60
    return start < to && end > from
  })
}

/** Prognoza dla okna wolnego czasu (WeatherAPI do 3 dni, dalej Open-Meteo do 16); gdy brak, mówimy to wprost. */
export function WeatherPill({ weather, freeTime }: { weather: WeatherState; freeTime: FreeTime }) {
  const { t } = useLanguage()
  const forecast = weather.forecast?.date === freeTime.date ? weather.forecast : null

  if (!forecast) {
    if (weather.status === 'loading' || weather.status === 'idle') {
      return (
        <p className="weather-pill weather-pill--muted">
          <span className="weather-pill__text">{t('weatherLoading')}</span>
        </p>
      )
    }
    return (
      <p className="weather-pill weather-pill--muted">
        <span className="weather-pill__text">{t('weatherMissing')}</span>
      </p>
    )
  }
  if (!forecast.available) {
    return (
      <p
        className="weather-pill weather-pill--muted"
        title={forecast.reason ?? 'Prognoza obejmuje najwyżej 16 dni naprzód'}
      >
        <span className="weather-pill__text">{t('weatherMissing')}</span>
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
  const tempRange = formatTempRange(temps)
  const tempLabel = tempRange ? `temperatura ${tempRange}` : null

  const bad = overlapping(forecast.bad_weather_periods, from, to)
  if (bad.length === 0) {
    const text = `Bez opadów w Twoim czasie${tempLabel ? `, ${tempLabel}` : ''}`
    return (
      <p className="weather-pill weather-pill--fine" title={text}>
        <span className="weather-pill__icon weather-pill__icon--sun" aria-hidden="true" />
        <span className="weather-pill__text">{text}</span>
      </p>
    )
  }

  const snow = overlapping(forecast.snow_periods, from, to).length > 0
  const rain = overlapping(forecast.rain_periods, from, to).length > 0
  const when = bad
    .map((period) => {
      if (period.until_next_day) return `${t('fromInline')} ${period.from}`
      if (period.to === '23:59') return `${period.from}–24:00`
      return `${period.from}–${period.to}`
    })
    .join(', ')
  const text = t(snow && rain ? 'rainSnowShort' : snow ? 'snowShort' : 'rainShort', { when })
  return (
    <p className="weather-pill weather-pill--wet" title={text}>
      <span className="weather-pill__icon weather-pill__icon--rain" aria-hidden="true" />
      <span className="weather-pill__text">{text}</span>
    </p>
  )
}
