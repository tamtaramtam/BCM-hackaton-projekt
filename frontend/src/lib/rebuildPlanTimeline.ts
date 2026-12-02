import { fetchTransitRoute, type TransitRouteQuery } from '../api'
import type { PlanItem, PlanStop, TransitRoute } from '../types/dayPlan'

/** Ustawienia trasy przekazywane do /api/transit/route (z profilu i z „Ułatwień”). */
export type RouteMobility = Pick<
  TransitRouteQuery,
  'max_transfers' | 'walk_speed' | 'max_walk_m' | 'wheelchair' | 'mode'
>

export function parseHm(value: string | null | undefined): number | null {
  if (!value) return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function formatHm(totalMinutes: number): string {
  const wrapped = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60)
  const h = Math.floor(wrapped / 60)
  const m = wrapped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const FALLBACK_M_PER_MIN: Record<string, number> = {
  walk: 80,
  bike: 250,
  car: 500,
}

function directFallback(
  from: { lat: number; lon: number; name: string },
  to: { lat: number; lon: number; name: string },
  departHm: string,
  mode: 'walk' | 'bike' | 'car' = 'walk',
): TransitRoute {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(to.lat - from.lat)
  const dLon = toRad(to.lon - from.lon)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLon / 2) ** 2
  const meters = Math.round(2 * R * Math.asin(Math.sqrt(a)) * 1.25)
  const mPerMin = FALLBACK_M_PER_MIN[mode] ?? 80
  const minutes = Math.max(1, Math.ceil(meters / mPerMin))
  const departMin = parseHm(departHm) ?? 12 * 60
  const arriveMin = departMin + minutes
  const labels = { walk: 'Pieszo', bike: 'Rowerem', car: 'Samochodem' }
  return {
    depart: departHm,
    arrive: formatHm(arriveMin),
    depart_s: departMin * 60,
    arrive_s: arriveMin * 60,
    duration_min: minutes,
    transfers: 0,
    walk_meters: mode === 'walk' ? meters : 0,
    lines: [],
    legs: [
      {
        type: mode,
        from,
        to,
        meters,
        minutes,
        depart: departHm,
        arrive: formatHm(arriveMin),
        path: [
          [from.lat, from.lon],
          [to.lat, to.lon],
        ],
        geometry_source: 'straight',
      },
    ],
    summary: `${labels[mode]} ok. ${minutes} min (${meters} m).`,
  }
}

/** Brakujące ścieżki odcinków pieszych/rower/auto zastępuje linią prostą (mapa). */
export function ensureWalkPaths(route: { legs?: TransitRoute['legs'] }) {
  for (const leg of route.legs ?? []) {
    if (
      (leg.type === 'walk' || leg.type === 'bike' || leg.type === 'car') &&
      (!leg.path || leg.path.length < 2) &&
      leg.from?.lat != null &&
      leg.to?.lat != null
    ) {
      leg.path = [
        [leg.from.lat, leg.from.lon],
        [leg.to.lat, leg.to.lon],
      ]
      leg.geometry_source = leg.geometry_source ?? 'straight'
    }
  }
}

async function fetchRouteOrWalk(
  from: { lat: number; lon: number; name: string },
  to: { lat: number; lon: number; name: string },
  date: string,
  departHm: string,
  mobility: RouteMobility,
): Promise<TransitRoute> {
  try {
    const route = await fetchTransitRoute({
      from_lat: from.lat,
      from_lon: from.lon,
      to_lat: to.lat,
      to_lon: to.lon,
      date,
      time: departHm,
      ...mobility,
    })
    ensureWalkPaths(route)
    return route
  } catch {
    const mode = mobility.mode
    const direct = mode === 'bike' || mode === 'car' || mode === 'walk' ? mode : 'walk'
    return directFallback(from, to, departHm, direct)
  }
}

/**
 * Buduje oś czasu. Gdy punkt ma preferredStart, dojazd jest „przyklejony”
 * do wydarzenia: wyjazd możliwie późno, żeby przyjechać na godzinę startu
 * (zamiast jechać od razu i czekać długo na miejscu).
 */
export async function rebuildPlanTimeline(options: {
  stops: PlanStop[]
  date: string
  start: { lat: number; lon: number; name: string }
  timeFrom: string
  mobility?: RouteMobility
}): Promise<{ items: PlanItem[]; warnings: string[] }> {
  const { stops, date, start, timeFrom } = options
  const mobility = options.mobility ?? {}
  const warnings: string[] = []
  const items: PlanItem[] = []

  if (stops.length === 0) return { items, warnings }

  let cursorMin = parseHm(timeFrom) ?? 10 * 60
  let from = { lat: start.lat, lon: start.lon, name: start.name }

  for (const stop of stops) {
    const preferred = parseHm(stop.preferredStart ?? undefined)
    const breakBefore = Math.max(0, Math.round(stop.breakBeforeMinutes ?? 0))
    const to = { lat: stop.lat, lon: stop.lon, name: stop.title }
    const prevEnd = cursorMin

    // 1) Sonda: ile trwa dojazd, gdy wyjedziemy od razu po poprzednim punkcie
    const probe = await fetchRouteOrWalk(from, to, date, formatHm(prevEnd), mobility)
    const probeDuration = Math.max(1, probe.duration_min)

    let departMin = prevEnd
    let route = probe

    if (preferred != null) {
      // Chcemy być na miejscu na preferred (minus opcjonalna przerwa tuż przed startem)
      const targetArrive = preferred - breakBefore
      const idealDepart = targetArrive - probeDuration

      if (idealDepart >= prevEnd) {
        // Wyjedź później — dojazd tuż przed wydarzeniem
        departMin = idealDepart
        route = await fetchRouteOrWalk(from, to, date, formatHm(departMin), mobility)

        // Doprecyzuj raz, gdy rzeczywisty czas ≠ sonda
        const actualDuration = Math.max(1, route.duration_min)
        const refinedDepart = preferred - breakBefore - actualDuration
        if (refinedDepart >= prevEnd && Math.abs(refinedDepart - departMin) >= 3) {
          departMin = refinedDepart
          route = await fetchRouteOrWalk(from, to, date, formatHm(departMin), mobility)
        }
      } else {
        // Nie zdążymy wyjechać później — jedziemy ASAP
        departMin = prevEnd
        route = probe
      }
    }

    // Luz przed wyjazdem (zostałeś w poprzednim miejscu / wolne)
    if (departMin - prevEnd >= 1) {
      items.push({
        kind: 'break',
        start: formatHm(prevEnd),
        end: formatHm(departMin),
        minutes: departMin - prevEnd,
      })
    }

    items.push({
      kind: 'travel',
      depart: route.depart,
      arrive: route.arrive,
      duration_min: route.duration_min,
      transfers: route.transfers,
      lines: route.lines,
      legs: route.legs,
    })

    const arriveMin = parseHm(route.arrive) ?? departMin + route.duration_min
    let startMin = arriveMin + breakBefore

    if (preferred != null && startMin < preferred) {
      // Przyjazd przed startem — czekamy na miejscu; przy oknie (wystawa) wchodzimy po przyjeździe
      startMin = preferred
    } else if (preferred != null && !stop.flexible && startMin > preferred) {
      // Wcześniejszy pobyt albo dojazd wychodzi za stałą godzinę. Start jedzie do przodu,
      // żeby ten punkt nie nachodził na poprzedni.
      warnings.push(
        `„${stop.title}”: wcześniejszy punkt kończy się o ${formatHm(prevEnd)}, więc start przesunięto z ${formatHm(preferred)} na ${formatHm(startMin)}, żeby punkty się nie nakładały.`,
      )
    }
    const windowEnd = parseHm(stop.windowEnd ?? undefined)

    if (startMin - arriveMin >= 1) {
      items.push({
        kind: 'break',
        start: formatHm(arriveMin),
        end: formatHm(startMin),
        minutes: startMin - arriveMin,
      })
    }

    const visit = Math.max(15, Math.round(stop.visitMinutes) || 60)
    const endMin = startMin + visit
    if (stop.kind === 'event' && stop.flexible && windowEnd == null) {
      warnings.push(
        `„${stop.title}”: podany jest tylko zakres dat, bez godzin otwarcia — sprawdź je pod linkiem.`,
      )
    }
    if (stop.flexible && windowEnd != null && endMin > windowEnd) {
      warnings.push(
        `„${stop.title}”: czynne do ${formatHm(windowEnd)}, a plan zakłada pobyt do ${formatHm(endMin)}.`,
      )
    }
    if (stop.kind === 'event' && stop.event) {
      items.push({
        kind: 'event',
        start: formatHm(startMin),
        end: formatHm(endMin),
        end_time_estimated: Boolean(stop.flexible) || !stop.event.end_time,
        indoor: stop.event.indoor ?? null,
        event: stop.event,
      })
    } else if (stop.attraction) {
      items.push({
        kind: 'attraction',
        start: formatHm(startMin),
        end: formatHm(endMin),
        end_time_estimated: true,
        indoor: stop.attraction.indoor ?? null,
        attraction: stop.attraction,
      })
    }

    cursorMin = endMin
    from = to
  }

  return { items, warnings }
}
