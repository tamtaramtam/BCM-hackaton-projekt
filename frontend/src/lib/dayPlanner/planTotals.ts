import type { PlanItem, PlanTotals, WeatherForecast } from '../../types/dayPlan'
import { parseHm } from '../rebuildPlanTimeline'
import type { FreeTime } from './types'
import { formatPeriod } from '../weatherText'

function itemPrice(item: PlanItem): number | null {
  if (item.kind === 'event') {
    const price = item.event.price
    if (price.is_free === true) return 0
    return price.amount_min ?? null
  }
  if (item.kind === 'attraction') {
    return item.attraction.is_free === true ? 0 : null
  }
  return null
}

/** Podsumowanie liczone tak jak w planerze backendu (cena nieznana = nie zgadujemy). */
export function computeTotals(items: PlanItem[]): PlanTotals {
  let events = 0
  let knownCost = 0
  let unknownCost = 0
  let travel = 0
  let transfers = 0
  for (const item of items) {
    if (item.kind === 'travel') {
      travel += item.duration_min
      transfers += item.transfers ?? 0
      continue
    }
    if (item.kind === 'break') continue
    events += 1
    const price = itemPrice(item)
    if (price == null) unknownCost += 1
    else knownCost += price
  }
  return {
    events,
    known_cost: knownCost,
    unknown_cost_items: unknownCost,
    travel_min: travel,
    transfers,
  }
}

function itemTitle(item: PlanItem): string {
  if (item.kind === 'event') return item.event.title
  if (item.kind === 'attraction') return item.attraction.name
  return ''
}

/** Ostrzeżenia dla planu ułożonego ręcznie (dla planu z backendu liczy je serwer). */
export function localWarnings(
  items: PlanItem[],
  freeTime: FreeTime,
  forecast: WeatherForecast | null,
): string[] {
  const warnings: string[] = []
  const limit = parseHm(freeTime.timeTo)
  const stops = items.filter((item) => item.kind === 'event' || item.kind === 'attraction')
  const last = stops[stops.length - 1]
  if (last && (last.kind === 'event' || last.kind === 'attraction') && limit != null) {
    const end = parseHm(last.end)
    if (end != null && end > limit) {
      warnings.push(`Plan kończy się o ${last.end}, czyli po Twoim czasie (do ${freeTime.timeTo}).`)
    }
  }

  const weatherPeriods =
    forecast?.bad_weather_periods ??
    [...(forecast?.rain_periods ?? []), ...(forecast?.snow_periods ?? [])]
  if (forecast?.available && weatherPeriods.length > 0) {
    for (const item of stops) {
      if ((item.kind !== 'event' && item.kind !== 'attraction') || item.indoor !== false) continue
      const start = parseHm(item.start) ?? 0
      const end = parseHm(item.end) ?? start
      const overlap = weatherPeriods.find((period) => {
        const from = parseHm(period.from) ?? 0
        const to = parseHm(period.to) ?? 24 * 60
        return from < end && to > start
      })
      if (overlap) {
        warnings.push(
          `„${itemTitle(item)}” jest na zewnątrz, a prognoza przewiduje opady ${formatPeriod(overlap)}.`,
        )
      }
    }
  }

  const unknownPrice = stops.filter((item) => itemPrice(item) == null).length
  if (unknownPrice > 0) {
    warnings.push(
      unknownPrice === 1
        ? '1 punkt bez podanej ceny — sprawdź pod linkiem.'
        : `${unknownPrice} punkty bez podanej ceny — sprawdź pod linkami.`,
    )
  }
  return warnings
}
