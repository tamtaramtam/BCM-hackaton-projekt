import { useMemo, useRef, useState } from 'react'
import {
  ConversationProvider,
  useConversation,
  useConversationClientTool,
} from '@elevenlabs/react'
import {
  eventVisitMinutes,
  getWeatherSummary,
  searchIdeas,
  type CatalogCandidate,
} from '../../lib/agentCatalog'
import { loadGuestProfile } from '../../lib/profileCookie'
import { planStopFromAttraction, planStopFromEvent } from '../../lib/planStops'
import { formatPlanForAgent } from '../../lib/planSchedule'
import { isFarWalk } from '../../lib/walkRoute'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { fetchPlaces, type Attraction } from '../../api'
import type { Event } from '../../types/event'
import type { PlanStop } from '../../types/dayPlan'
import type { AgeRange, Interest } from '../../types/user'

function visitOverrides(raw: unknown): Map<string, number> {
  const overrides = new Map<string, number>()
  const text = typeof raw === 'string' ? raw : ''
  for (const part of text.split(/[,;]+/)) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const id = part.slice(0, eq).trim()
    const minutes = Number(part.slice(eq + 1).trim())
    if (!id || !Number.isFinite(minutes)) continue
    overrides.set(id, Math.min(480, Math.max(10, Math.round(minutes))))
  }
  return overrides
}

function withEstimate(stop: PlanStop, overrides: Map<string, number>): PlanStop {
  if (stop.visitUserSet || stop.visitKnown !== false) return stop
  const minutes = overrides.get(stop.key)
  if (minutes == null) return stop
  return { ...stop, visitMinutes: minutes, visitEstimated: true, visitKnown: false }
}

function keepUserEdit(fresh: PlanStop, prior: PlanStop | undefined): PlanStop {
  if (!prior?.visitUserSet && !prior?.startUserSet) return fresh
  return {
    ...fresh,
    visitMinutes: prior.visitUserSet ? prior.visitMinutes : fresh.visitMinutes,
    visitUserSet: prior.visitUserSet,
    visitBaseline: prior.visitBaseline,
    visitEstimated: prior.visitUserSet ? false : fresh.visitEstimated,
    preferredStart: prior.startUserSet ? prior.preferredStart : fresh.preferredStart,
    startUserSet: prior.startUserSet,
    breakBeforeMinutes: prior.startUserSet ? prior.breakBeforeMinutes : fresh.breakBeforeMinutes,
  }
}

function visitBit(item: CatalogCandidate): string | null {
  if (item.visit_minutes == null) return 'pobyt: brak — oszacuj minuty'
  if (item.source === 'attraction') return `pobyt ok. ${item.visit_minutes} min`
  return `pobyt ${item.visit_minutes} min`
}

function idList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).map((part) => part.trim()).filter(Boolean)
  return String(raw || '')
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

/** Równoległe search_ideas (koncert + park) nie mogą się nawzajem wymazywać. */
function mergeCatalog<T>(previous: T[], incoming: T[], key: (item: T) => string, limit: number): T[] {
  const map = new Map<string, T>()
  for (const item of previous) map.set(key(item), item)
  for (const item of incoming) {
    map.delete(key(item))
    map.set(key(item), item)
  }
  const merged = [...map.values()]
  return merged.length > limit ? merged.slice(-limit) : merged
}

function categoryList(raw: unknown): string[] {
  return String(raw || '')
    .split(/[,;|/]/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function coordinate(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

const AGENT_ID = (import.meta.env.VITE_ELEVENLABS_AGENT_ID as string | undefined)?.trim() || ''

export function isElevenLabsConfigured(): boolean {
  return AGENT_ID.length > 0
}

function ElevenLabsSession() {
  const { freeTime, plan, setFreeTime, actions } = useDayPlanner()
  const [error, setError] = useState<string | null>(null)
  const [lastAgentLine, setLastAgentLine] = useState<string | null>(null)
  const catalogRef = useRef<{
    candidates: CatalogCandidate[]
    events: Event[]
    attractions: Attraction[]
  }>({ candidates: [], events: [], attractions: [] })
  const freeTimeRef = useRef(freeTime)
  const planRef = useRef(plan)
  const actionsRef = useRef(actions)
  const setFreeTimeRef = useRef(setFreeTime)
  freeTimeRef.current = freeTime
  planRef.current = plan
  actionsRef.current = actions
  setFreeTimeRef.current = setFreeTime

  const profile = useMemo(() => loadGuestProfile(), [])
  const ageRange = (profile.preferences.age_range ?? null) as AgeRange | null
  const interests = profile.preferences.interests as Interest[]

  useConversationClientTool('get_weather', async (params: Record<string, unknown>) => {
    try {
      return await getWeatherSummary({
        date: freeTimeRef.current.date,
        lat: freeTimeRef.current.start.lat,
        lon: freeTimeRef.current.start.lon,
        timeFrom: typeof params.time_from === 'string' ? params.time_from : undefined,
        timeTo: typeof params.time_to === 'string' ? params.time_to : undefined,
      })
    } catch (err) {
      return `Błąd pogody: ${err instanceof Error ? err.message : 'nieznany'}`
    }
  })

  useConversationClientTool('set_my_location', async (params: Record<string, unknown>) => {
    const query = String(params.query || '').trim()
    const lat = Number(params.lat)
    const lon = Number(params.lon)
    const here = freeTimeRef.current
    const radiusKm = here.radiusKm
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      const name = query || 'wybrane miejsce'
      setFreeTimeRef.current({
        start: { lat, lon, name, source: 'search' },
      })
      return `Punkt ustawiony: ${name}. lat ${lat}, lon ${lon}. Promień ${radiusKm} km bez zmian. Kolejne search_ideas podaj z tymi lat i lon.`
    }
    if (query.length < 2) return 'Podaj ulicę lub miejsce, np. ulica Długa albo Wrzeszcz.'
    try {
      const data = await fetchPlaces(query)
      const places = data.results.filter((hit) => hit.kind === 'place' && hit.lat != null && hit.lon != null)
      const pick = places[0] ?? data.results.find((hit) => hit.lat != null && hit.lon != null)
      if (!pick) return `Nie znalazłem „${query}” w Gdańsku (OpenStreetMap).`
      setFreeTimeRef.current({
        start: {
          lat: pick.lat,
          lon: pick.lon,
          name: pick.name || query,
          source: 'search',
        },
      })
      const where = pick.description || pick.name
      return `Punkt ustawiony: ${where}. lat ${pick.lat}, lon ${pick.lon}. Promień ${radiusKm} km bez zmian. Kolejne search_ideas podaj z tymi lat i lon.`
    } catch (err) {
      return `Błąd lokalizacji: ${err instanceof Error ? err.message : 'nieznany'}`
    }
  })

  useConversationClientTool('get_current_plan', async () => {
    const current = planRef.current
    const window = freeTimeRef.current
    return formatPlanForAgent({
      date: window.date,
      timeFrom: window.timeFrom,
      timeTo: window.timeTo,
      stops: current.stops,
      items: current.items,
    })
  })

  useConversationClientTool('search_ideas', async (params: Record<string, unknown>) => {
    try {
      const radiusRaw = params.radius_km
      const lat = coordinate(params.lat)
      const lon = coordinate(params.lon)
      const currentPlan = planRef.current
      const here = freeTimeRef.current
      const lastStop = currentPlan.stops[currentPlan.stops.length - 1]
      const origin = lastStop
        ? { lat: lastStop.lat, lon: lastStop.lon, label: `ostatniego punktu (${lastStop.title})` }
        : lat != null && lon != null
          ? { lat, lon, label: 'podanego miejsca' }
          : { lat: here.start.lat, lon: here.start.lon, label: here.start.name || 'punktu na mapie' }
      const result = await searchIdeas({
        mapRange: { lat: here.start.lat, lon: here.start.lon, radiusKm: here.radiusKm, label: here.start.name },
        planDate: here.date,
        time_from: typeof params.time_from === 'string' ? params.time_from : undefined,
        time_to: typeof params.time_to === 'string' ? params.time_to : undefined,
        categories: categoryList(params.categories),
        area_query: typeof params.area_query === 'string' ? params.area_query : undefined,
        lat,
        lon,
        radius_km: radiusRaw != null && radiusRaw !== '' ? Number(radiusRaw) : undefined,
        origin,
      })
      const prev = catalogRef.current
      catalogRef.current = {
        candidates: mergeCatalog(prev.candidates, result.candidates, (item) => item.id, 400),
        events: mergeCatalog(prev.events, result.events, (item) => item.id, 400),
        attractions: mergeCatalog(prev.attractions, result.attractions, (item) => item.id, 400),
      }
      const lines = result.candidates.map((item, index) => {
        const bits = [
          `${index + 1}. ${item.id}`,
          item.title,
          item.kind ? `kind:${item.kind}` : null,
          item.start ? `start ${item.start}` : null,
          item.price ? `cena ${item.price}` : null,
          item.indoor === true ? 'indoor' : item.indoor === false ? 'outdoor' : 'indoor?',
          item.distance_m != null ? `${Math.round(item.distance_m)}m` : null,
          item.walk_min != null
            ? `pieszo ok. ${item.walk_min} min${isFarWalk(item.walk_min) ? ' (daleko)' : ''}`
            : null,
          visitBit(item),
          item.hours_note || null,
        ].filter(Boolean)
        return bits.join(' | ')
      })
      const route = result.walkRoute ? `${result.walkRoute}\n` : ''
      return `${result.summary}\n${route}${lines.join('\n') || 'Brak wyników w tych ramach.'}`
    } catch (err) {
      return `Błąd search_ideas: ${err instanceof Error ? err.message : 'nieznany'}`
    }
  })

  useConversationClientTool('update_plan', async (params: Record<string, unknown>) => {
    const currentPlan = planRef.current
    const window = freeTimeRef.current
    let stops = [...currentPlan.stops]
    const timeFrom =
      typeof params.time_from === 'string' && params.time_from.trim()
        ? params.time_from.trim().slice(0, 5)
        : window.timeFrom
    const timeTo =
      typeof params.time_to === 'string' && params.time_to.trim()
        ? params.time_to.trim().slice(0, 5)
        : window.timeTo
    const missing: string[] = []
    const needEstimate: string[] = []
    const overrides = visitOverrides(params.visit_minutes)

    const resolve = (id: string): PlanStop | null => {
      const prior = currentPlan.stops.find((stop) => stop.key === id)
      const existing = stops.find((stop) => stop.key === id) ?? prior
      if (existing) return keepUserEdit(existing, prior)
      const { events, attractions } = catalogRef.current
      if (id.startsWith('event:')) {
        const event = events.find((item) => `event:${item.id}` === id)
        if (!event) return null
        const stop = planStopFromEvent(event, 'manual')
        if (!stop) return null
        return keepUserEdit(
          { ...stop, visitKnown: eventVisitMinutes(event) != null, visitEstimated: false },
          prior,
        )
      }
      if (id.startsWith('attraction:')) {
        const attraction = attractions.find((item) => `attraction:${item.id}` === id)
        return attraction
          ? keepUserEdit(
              { ...planStopFromAttraction(attraction, 'manual'), visitKnown: true, visitEstimated: false },
              prior,
            )
          : null
      }
      return null
    }

    for (const id of idList(params.remove_ids)) {
      stops = stops.filter((stop) => stop.key !== id)
    }

    const replacements = String(params.replace_ids || '')
      .split(/[,;]+/)
      .map((part) => part.trim())
      .filter(Boolean)
    for (const pair of replacements) {
      const eq = pair.indexOf('=')
      if (eq <= 0) continue
      const fromId = pair.slice(0, eq).trim()
      const toId = pair.slice(eq + 1).trim()
      if (!fromId || !toId) continue
      const next = resolve(toId)
      if (!next) {
        missing.push(toId)
        continue
      }
      const timed = withEstimate(next, overrides)
      if (timed.visitKnown === false && !timed.visitEstimated) {
        needEstimate.push(toId)
        continue
      }
      const index = stops.findIndex((stop) => stop.key === fromId)
      if (index >= 0) stops[index] = timed
      else if (!stops.some((stop) => stop.key === timed.key)) stops.push(timed)
    }

    for (const id of idList(params.add_ids)) {
      if (stops.some((stop) => stop.key === id)) continue
      const next = resolve(id)
      if (!next) {
        missing.push(id)
        continue
      }
      const timed = withEstimate(next, overrides)
      if (timed.visitKnown === false && !timed.visitEstimated) {
        needEstimate.push(id)
        continue
      }
      stops.push(timed)
    }

    stops = stops.map((stop) => withEstimate(stop, overrides))

    const saved = await actionsRef.current.replaceStops(stops, timeFrom, timeTo)
    const readout = formatPlanForAgent({
      date: window.date,
      timeFrom,
      timeTo,
      stops,
      items: saved?.items,
    })
    const notes = [
      needEstimate.length
        ? `Brak czasu pobytu dla ${needEstimate.join(', ')}. Oszacuj minuty i podaj visit_minutes, np. ${needEstimate[0]}=60.`
        : null,
      missing.length ? `Nie znaleziono id (najpierw search_ideas): ${missing.join(', ')}.` : null,
    ].filter(Boolean)
    if (notes.length === 0) return readout
    return `${readout} ${notes.join(' ')}`
  })

  const { startSession, endSession, status, isSpeaking, isListening, isMuted, setMuted } =
    useConversation({
      onConnect: () => setError(null),
      onDisconnect: () => setLastAgentLine(null),
      onError: (err) => {
        setError(typeof err === 'string' ? err : 'Błąd połączenia z ElevenLabs')
      },
      onMessage: (msg) => {
        const line =
          msg && typeof msg === 'object' && 'message' in msg && typeof (msg as { message: unknown }).message === 'string'
            ? (msg as { message: string; source?: string }).message
            : null
        const source =
          msg && typeof msg === 'object' && 'source' in msg
            ? String((msg as { source?: string }).source ?? '')
            : ''
        if (line && (source === 'ai' || source === 'assistant' || !source)) {
          setLastAgentLine(line)
        }
      },
    })

  const statusLabel = useMemo(() => {
    if (status === 'connected') {
      if (isSpeaking) return 'Mówi…'
      if (isListening) return 'Słucha…'
      return 'Połączono'
    }
    if (status === 'connecting') return 'Łączenie…'
    return 'Rozłączono'
  }, [status, isSpeaking, isListening])

  const busy = status === 'connecting'

  return (
    <div className="el-assistant">
      <div className="el-assistant__row">
        <p className="el-assistant__status">{statusLabel}</p>
        <div className="el-assistant__actions">
          {status !== 'connected' ? (
            <button
              type="button"
              className="btn btn--primary btn--compact"
              disabled={busy}
              onClick={() => {
                setError(null)
                void (async () => {
                  const here = freeTimeRef.current
                  let weatherSummary =
                    'Prognoza niedostępna przy starcie — użyj get_weather, jeśli potrzebujesz aktualizacji.'
                  try {
                    weatherSummary = await getWeatherSummary({
                      date: here.date,
                      lat: here.start.lat,
                      lon: here.start.lon,
                    })
                  } catch {
                    // zostaw fallback
                  }
                  startSession({
                    agentId: AGENT_ID,
                    connectionType: 'websocket',
                    dynamicVariables: {
                      user_district: here.start.name || profile.residence || 'Centrum Gdańska',
                      user_street: '',
                      user_interests: interests.join(', '),
                      user_age_range: ageRange || '',
                      search_radius_km: String(here.radiusKm ?? 5),
                      include_paid: 'true',
                      user_transport: profile.preferences.preferred_transport || '',
                      user_accessibility: profile.preferences.accessibility_needs.join(', '),
                      weather_summary: weatherSummary,
                      user_lat: String(here.start.lat),
                      user_lon: String(here.start.lon),
                    },
                  })
                })()
              }}
            >
              {busy ? 'Łączenie…' : 'Rozpocznij rozmowę'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() => setMuted(!isMuted)}
              >
                {isMuted ? 'Włącz mikrofon' : 'Wycisz mikrofon'}
              </button>
              <button type="button" className="btn btn--ghost btn--compact" onClick={() => endSession()}>
                Zakończ
              </button>
            </>
          )}
        </div>
      </div>
      {error && <p className="el-assistant__error">{error}</p>}
      {lastAgentLine && <p className="el-assistant__line">{lastAgentLine}</p>}
      <p className="el-assistant__hint">
        Głos: odczyt planu → pomysły w ramach (czas, kategoria, okrąg) → zapis na osi czasu. Rozmowa nadpisuje profil.
      </p>
    </div>
  )
}

export function ElevenLabsAssistant() {
  if (!isElevenLabsConfigured()) return null

  return (
    <ConversationProvider>
      <ElevenLabsSession />
    </ConversationProvider>
  )
}
