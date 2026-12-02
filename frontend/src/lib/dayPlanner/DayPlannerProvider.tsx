import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fetchPlan, fetchWeather, replacePlanEvent } from '../../api'
import type { DayPlanResponse, ModifierId, PlanAlternative, PlanItem, PlanStop } from '../../types/dayPlan'
import type { AccessibilityNeed } from '../../types/user'
import { PROFILE_UPDATED_EVENT } from '../accountProfile'
import { loadGuestProfile, saveGuestProfile } from '../profileCookie'
import { parseHm, rebuildPlanTimeline } from '../rebuildPlanTimeline'
import { tr } from '../../i18n/runtime'
import { scrollPageToTop } from '../scrollToTop'
import { dateLong, describeError } from '../text'
import { buildPlanRequest, defaultFreeTime, defaultWindow, mobilityForRoutes } from './planRequest'
import { alternativesByStop, prepareItems, stopsFromItems } from './planResponse'
import { computeTotals, localWarnings } from './planTotals'
import {
  flushAccountPlans,
  loadAccountPlans,
  loadGuestPlans,
  mergePlans,
  queueAccountPlans,
  saveAccountPlans,
  saveGuestPlans,
  withDay,
} from './savedDays'
import { useAuth } from '../../context/AuthContext'
import type { DayPlannerApi, FreeTime, PlanSnapshot, PlanState, SavedDay, WeatherState } from './types'
import { DayPlannerContext } from './useDayPlanner'

const EMPTY_PLAN: PlanState = {
  mode: 'empty',
  stops: [],
  items: [],
  alternatives: {},
  totals: null,
  warnings: [],
  summary: null,
  modifiers: [],
  excludeIds: [],
  dropped: [],
  undo: null,
  status: 'idle',
  error: null,
  lastChange: null,
}

function snapshotOf(plan: PlanState): PlanSnapshot {
  return {
    mode: plan.mode,
    stops: plan.stops,
    items: plan.items,
    alternatives: plan.alternatives,
    totals: plan.totals,
    warnings: plan.warnings,
    summary: plan.summary,
    modifiers: plan.modifiers,
    excludeIds: plan.excludeIds,
  }
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

/** Nowy punkt wstawiamy chronologicznie (wg godziny ze źródła), elastyczne na koniec. */
function insertChronologically(stops: PlanStop[], stop: PlanStop): PlanStop[] {
  const at = stop.flexible ? null : parseHm(stop.preferredStart ?? undefined)
  if (at == null) return [...stops, stop]
  const index = stops.findIndex((row) => {
    const other = row.flexible ? null : parseHm(row.preferredStart ?? undefined)
    return other != null && other > at
  })
  if (index < 0) return [...stops, stop]
  return [...stops.slice(0, index), stop, ...stops.slice(index)]
}

type ServerOptions = {
  label: string
  modifiers?: ModifierId[]
  keep?: string[]
  /** Id punktów oznaczanych jako „wybrane ręcznie” w nowym planie. */
  manual?: string[]
  exclude?: string[]
  resetExclude?: boolean
  replace?: { drop: string; planIds: string[] }
  /** Tytuły punktów spoza obecnego planu (np. wybrany zamiennik) — do komunikatu „nie zmieściło się”. */
  titles?: Record<string, string>
}

function initialFreeTime(): FreeTime {
  const base = defaultFreeTime()
  const saved = loadGuestPlans().find((day) => day.date === base.date)
  if (!saved) return base
  return {
    ...base,
    timeFrom: saved.timeFrom,
    timeTo: saved.timeTo,
    start: saved.start,
    windowTouched: true,
  }
}

export function DayPlannerProvider({ children }: { children: ReactNode }) {
  const [freeTime, setFreeTimeState] = useState<FreeTime>(initialFreeTime)
  const [plan, setPlan] = useState<PlanState>(EMPTY_PLAN)
  const [savedDays, setSavedDays] = useState<SavedDay[]>(loadGuestPlans)
  const [weather, setWeather] = useState<WeatherState>({ status: 'idle', forecast: null })
  const [profile, setProfile] = useState(() => loadGuestProfile().preferences)

  const freeTimeRef = useRef(freeTime)
  const planRef = useRef(plan)
  const savedDaysRef = useRef(savedDays)
  const profileRef = useRef(profile)
  const weatherRef = useRef(weather)
  const seqRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const patchTimer = useRef<number | null>(null)
  const contextTimer = useRef<number | null>(null)

  useEffect(() => {
    freeTimeRef.current = freeTime
  }, [freeTime])
  useEffect(() => {
    planRef.current = plan
  }, [plan])
  useEffect(() => {
    savedDaysRef.current = savedDays
  }, [savedDays])
  useEffect(() => {
    profileRef.current = profile
  }, [profile])
  useEffect(() => {
    weatherRef.current = weather
  }, [weather])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      if (patchTimer.current) window.clearTimeout(patchTimer.current)
      if (contextTimer.current) window.clearTimeout(contextTimer.current)
    },
    [],
  )

  // ---------- ścieżka serwerowa: planer backendu (auto, modyfikatory, zamiana) ----------

  const runServer = useCallback(async (options: ServerOptions): Promise<DayPlanResponse | null> => {
    const ft = freeTimeRef.current
    const current = planRef.current
    const seq = ++seqRef.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const manualNow = current.stops.filter((stop) => stop.origin === 'manual').map((stop) => stop.refId)
    const modifiers = options.modifiers ?? current.modifiers
    const keep = options.keep ?? manualNow
    const manual = new Set(options.manual ?? manualNow)
    const exclude = unique([...(options.resetExclude ? [] : current.excludeIds), ...(options.exclude ?? [])])

    setPlan((prev) => ({ ...prev, status: 'loading', error: null }))
    const body = buildPlanRequest(ft, profileRef.current, { modifiers, keep, exclude })
    try {
      const response = options.replace
        ? await replacePlanEvent(
            { request: body, drop_event_id: options.replace.drop, plan_event_ids: options.replace.planIds },
            controller.signal,
          )
        : await fetchPlan(body, controller.signal)
      if (seq !== seqRef.current) return null

      const items = prepareItems(response.items)
      const stops = stopsFromItems(items, manual)
      const placed = new Set(stops.map((stop) => stop.refId))
      const dropped = keep
        .filter((id) => !placed.has(id) && id !== options.replace?.drop)
        .map(
          (id) =>
            options.titles?.[id] ?? current.stops.find((stop) => stop.refId === id)?.title ?? 'wybrany punkt',
        )

      setPlan({
        mode: stops.length > 0 ? 'auto' : 'empty',
        stops,
        items,
        alternatives: alternativesByStop(items),
        totals: response.totals ?? computeTotals(items),
        warnings: response.warnings ?? [],
        summary: response.summary ?? null,
        modifiers: response.modifiers ?? modifiers,
        excludeIds: exclude,
        dropped,
        undo: current.stops.length > 0 ? snapshotOf(current) : null,
        status: 'idle',
        error: null,
        lastChange: options.label,
      })
      if (response.weather && response.date === ft.date) {
        setWeather({ status: 'ready', forecast: response.weather })
      }
      return response
    } catch (err) {
      if (controller.signal.aborted || seq !== seqRef.current) return null
      setPlan((prev) => ({
        ...prev,
        status: 'idle',
        error: describeError(err, tr('planFailed')),
      }))
      return null
    }
  }, [])

  // ---------- ścieżka lokalna: ręczne zmiany, dojazdy liczone trasa po trasie ----------

  const rebuildLocal = useCallback(
    async (stops: PlanStop[], label: string, freeTimeOverride?: FreeTime): Promise<{ items: PlanItem[]; warnings: string[] } | null> => {
      const ft = freeTimeOverride ?? freeTimeRef.current
      const seq = ++seqRef.current
      abortRef.current?.abort()

      if (stops.length === 0) {
        setPlan((prev) => ({
          ...EMPTY_PLAN,
          undo: prev.stops.length > 0 ? snapshotOf(prev) : null,
          lastChange: label,
        }))
        return { items: [], warnings: [] }
      }

      setPlan((prev) => ({ ...prev, stops, status: 'loading', error: null }))
      try {
        const result = await rebuildPlanTimeline({
          stops,
          date: ft.date,
          start: ft.start,
          timeFrom: ft.timeFrom,
          mobility: mobilityForRoutes(profileRef.current, ft),
        })
        if (seq !== seqRef.current) return null
        const forecast = weatherRef.current.forecast?.date === ft.date ? weatherRef.current.forecast : null
        let warnings = result.warnings
        try {
          warnings = [...result.warnings, ...localWarnings(result.items, ft, forecast)]
        } catch {
          warnings = result.warnings
        }
        setPlan((prev) => {
          const alternatives: PlanState['alternatives'] = {}
          for (const stop of stops) {
            if (prev.alternatives[stop.key]) alternatives[stop.key] = prev.alternatives[stop.key]
          }
          return {
            ...prev,
            mode: 'manual',
            stops,
            items: result.items,
            alternatives,
            totals: computeTotals(result.items),
            warnings,
            summary: null,
            dropped: [],
            status: 'idle',
            error: null,
            lastChange: label,
          }
        })
        return { items: result.items, warnings }
      } catch (err) {
        if (seq !== seqRef.current) return null
        setPlan((prev) => ({
          ...prev,
          status: 'idle',
          error: describeError(err, tr('routesFailed')),
        }))
        return null
      }
    },
    [],
  )

  // ---------- zapis planów: baza dla konta, ciasteczko dla gościa ----------

  const { user, loading: authLoading } = useAuth()
  const persistTarget = useRef<'blocked' | 'guest' | string>('blocked')
  const seenIdentity = useRef<string | null>(null)

  const persistLibrary = useCallback((days: SavedDay[]) => {
    const target = persistTarget.current
    if (target === 'blocked') return
    if (target === 'guest') {
      saveGuestPlans(days)
      return
    }
    queueAccountPlans(target, days)
  }, [])

  const applyLibrary = useCallback((days: SavedDay[], clearIfMissing: boolean) => {
    savedDaysRef.current = days
    setSavedDays(days)
    const saved = days.find((day) => day.date === freeTimeRef.current.date)
    if (saved && saved.stops.length > 0) {
      const next: FreeTime = {
        ...freeTimeRef.current,
        timeFrom: saved.timeFrom,
        timeTo: saved.timeTo,
        start: saved.start,
        windowTouched: true,
      }
      freeTimeRef.current = next
      setFreeTimeState(next)
      const label = tr('planRestored', { date: dateLong(saved.date) })
      const opened: PlanState = { ...EMPTY_PLAN, mode: 'manual', stops: saved.stops, lastChange: label }
      planRef.current = opened
      setPlan(opened)
      void rebuildLocal(saved.stops, label, next)
      return
    }
    if (!clearIfMissing) return
    planRef.current = EMPTY_PLAN
    setPlan(EMPTY_PLAN)
  }, [rebuildLocal])

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    const userId = user?.id ?? null
    persistTarget.current = 'blocked'
    const switching = seenIdentity.current != null && seenIdentity.current !== (userId ?? 'guest')

    async function hydrate() {
      try {
        if (!userId) {
          const days = loadGuestPlans()
          if (cancelled) return
          persistTarget.current = 'guest'
          applyLibrary(days, switching)
          seenIdentity.current = 'guest'
          return
        }
        const remote = await loadAccountPlans(userId)
        if (cancelled) return
        const guest = loadGuestPlans()
        let days = remote
        if (guest.length > 0) {
          const merged = mergePlans(remote, guest)
          const guestAdds = guest.some((day) => !remote.some((row) => row.date === day.date))
          if (guestAdds) {
            await saveAccountPlans(userId, merged)
            if (cancelled) return
            days = merged
          }
          saveGuestPlans([])
        }
        persistTarget.current = userId
        applyLibrary(days, true)
        seenIdentity.current = userId
      } catch (err) {
        if (cancelled) return
        console.warn('Nie udało się odczytać planów z konta. Zostają plany z ciasteczka.', err)
        persistTarget.current = 'guest'
        applyLibrary(loadGuestPlans(), switching)
        seenIdentity.current = 'guest'
      }
    }

    void hydrate()
    return () => {
      cancelled = true
    }
  }, [authLoading, user?.id, applyLibrary])

  useEffect(() => {
    const flush = () => {
      void flushAccountPlans()
    }
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [])

  // ---------- kontekst „Twój wolny czas” ----------

  const setFreeTime = useCallback((patch: Partial<FreeTime>): boolean => {
    const current = freeTimeRef.current
    const next: FreeTime = { ...current, ...patch }
    if (patch.timeFrom !== undefined || patch.timeTo !== undefined) next.windowTouched = true

    if (patch.date && patch.date !== current.date) {
      const leaving: SavedDay = {
        date: current.date,
        timeFrom: current.timeFrom,
        timeTo: current.timeTo,
        start: current.start,
        stops: planRef.current.stops,
      }
      const library = withDay(savedDaysRef.current, current.date, leaving.stops.length > 0 ? leaving : null)
      savedDaysRef.current = library
      setSavedDays(library)
      persistLibrary(library)

      const saved = library.find((day) => day.date === patch.date)
      if (saved) {
        next.timeFrom = saved.timeFrom
        next.timeTo = saved.timeTo
        next.start = saved.start
        next.windowTouched = true
      } else if (!next.windowTouched) {
        Object.assign(next, defaultWindow(patch.date))
      }
      freeTimeRef.current = next
      setFreeTimeState(next)
      const stops = saved?.stops ?? []
      const opened: PlanState = {
        ...EMPTY_PLAN,
        mode: stops.length > 0 ? 'manual' : 'empty',
        stops,
        lastChange: stops.length > 0 ? `Otwarto plan na ${dateLong(patch.date)}` : null,
      }
      planRef.current = opened
      setPlan(opened)
      if (stops.length > 0) void rebuildLocal(stops, opened.lastChange ?? 'Otwarto plan', next)
      return true
    }
    freeTimeRef.current = next
    setFreeTimeState(next)
    return true
  }, [rebuildLocal, persistLibrary])

  // Zmiana godzin, startu, budżetu albo ułatwień przelicza istniejący plan
  const mobilityKey = JSON.stringify(freeTime.mobility)
  const profileKey = JSON.stringify(profile.accessibility_needs)
  const firstContextRun = useRef(true)
  useEffect(() => {
    if (firstContextRun.current) {
      firstContextRun.current = false
      return
    }
    if (planRef.current.stops.length === 0) return
    if (contextTimer.current) window.clearTimeout(contextTimer.current)
    contextTimer.current = window.setTimeout(() => {
      const current = planRef.current
      if (current.stops.length === 0) return
      if (current.mode === 'auto') void runServer({ label: tr('planFit') })
      else void rebuildLocal(current.stops, tr('routesRecalc'))
    }, 700)
  }, [
    freeTime.timeFrom,
    freeTime.timeTo,
    freeTime.start.lat,
    freeTime.start.lon,
    freeTime.budget,
    mobilityKey,
    profileKey,
    runServer,
    rebuildLocal,
  ])

  // Prognoza dla wybranego dnia i miejsca startu
  const { date, start } = freeTime
  const startLat = start.lat
  const startLon = start.lon
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setWeather((prev) => ({ status: 'loading', forecast: prev.forecast?.date === date ? prev.forecast : null }))
      fetchWeather({ date, lat: startLat, lon: startLon }, controller.signal)
        .then((forecast) => setWeather({ status: 'ready', forecast }))
        .catch(() => {
          if (!controller.signal.aborted) setWeather({ status: 'error', forecast: null })
        })
    }, 400)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [date, startLat, startLon])

  const reloadProfile = useCallback(() => {
    const guest = loadGuestProfile()
    setProfile(guest.preferences)
    // „Bez przesiadek” z ustawień konta trafia od razu do ustawień trasy
    const current = freeTimeRef.current
    const has = current.mobility.max_transfers === 0
    if (Boolean(guest.no_transfers) !== has) {
      const mobility = { ...current.mobility }
      if (guest.no_transfers) mobility.max_transfers = 0
      else delete mobility.max_transfers
      const next = { ...current, mobility }
      freeTimeRef.current = next
      setFreeTimeState(next)
    }
  }, [])

  useEffect(() => {
    const onProfileUpdated = () => reloadProfile()
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated)
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated)
  }, [reloadProfile])

  const saveAccessibility = useCallback((needs: AccessibilityNeed[], noTransfers: boolean) => {
    const stored = loadGuestProfile()
    const preferences = {
      ...stored.preferences,
      accessibility_needs: needs,
      profile_skipped: needs.length > 0 ? false : stored.preferences.profile_skipped,
    }
    saveGuestProfile({ ...stored, preferences, no_transfers: noTransfers })
    setProfile(preferences)
    const current = freeTimeRef.current
    const mobility = { ...current.mobility }
    if (noTransfers) mobility.max_transfers = 0
    else delete mobility.max_transfers
    const next = { ...current, mobility }
    freeTimeRef.current = next
    setFreeTimeState(next)
  }, [])

  // ---------- akcje planu ----------

  const actions = useMemo<DayPlannerApi['actions']>(() => {
    const findStop = (key: string) => planRef.current.stops.find((stop) => stop.key === key)

    return {
      autoPlan: () =>
        runServer({ label: tr('planBuilt'), modifiers: [], resetExclude: true }),

      replan: async () => {
        // „Ułóż od nowa”: pomiń punkty dobrane wcześniej przez planer, zostaw wybrane ręcznie
        const current = planRef.current
        const previous = current.stops.filter((stop) => stop.origin !== 'manual').map((stop) => stop.refId)
        const label = tr('planRebuilt')
        const response = await runServer({ label, exclude: previous })
        const placed = response?.items.some((item) => item.kind === 'event' || item.kind === 'attraction')
        if (response && !placed && current.excludeIds.length > 0) {
          // wyczerpały się propozycje — zacznij wykluczanie od nowa (tylko ostatni plan)
          return runServer({ label, exclude: previous, resetExclude: true })
        }
        return response
      },

      addAlternative: (alternative) => {
        const current = planRef.current
        if (current.stops.some((stop) => stop.refId === alternative.id)) return Promise.resolve(null)
        const manual = current.stops.filter((stop) => stop.origin === 'manual').map((stop) => stop.refId)
        scrollPageToTop()
        return runServer({
          label: `Dodano „${alternative.title}”`,
          keep: [...current.stops.map((stop) => stop.refId), alternative.id],
          manual: [...manual, alternative.id],
          titles: { [alternative.id]: alternative.title },
        })
      },

      setModifiers: (ids, label) =>
        runServer({
          label: label ?? 'Zmieniono plan',
          modifiers: ids,
        }),

      swapStop: (stopKey, alternative: PlanAlternative) => {
        const current = planRef.current
        const dropped = findStop(stopKey)
        if (!dropped) return Promise.resolve(null)
        const others = current.stops.filter((stop) => stop.key !== stopKey).map((stop) => stop.refId)
        const manual = current.stops
          .filter((stop) => stop.origin === 'manual' && stop.key !== stopKey)
          .map((stop) => stop.refId)
        return runServer({
          label: `Zamieniono „${dropped.title}” na „${alternative.title}”`,
          keep: [...others, alternative.id],
          manual: [...manual, alternative.id],
          exclude: [dropped.refId],
          titles: { [alternative.id]: alternative.title },
        })
      },

      replaceStop: (stopKey) => {
        const current = planRef.current
        const dropped = findStop(stopKey)
        if (!dropped) return Promise.resolve(null)
        return runServer({
          label: tr('lookingInstead', { title: dropped.title }),
          exclude: [dropped.refId],
          replace: { drop: dropped.refId, planIds: current.stops.map((stop) => stop.refId) },
        })
      },

      addStop: (stop, options) => {
        let ft = freeTimeRef.current
        if (options?.date && options.date !== ft.date) {
          if (!setFreeTime({ date: options.date })) return
          ft = freeTimeRef.current
        }
        const current = planRef.current
        if (current.stops.some((row) => row.key === stop.key)) return
        scrollPageToTop()
        void rebuildLocal(
          insertChronologically(current.stops, { ...stop, origin: 'manual' }),
          `Dodano „${stop.title}”`,
          ft,
        )
      },

      removeStop: (stopKey) => {
        const stop = findStop(stopKey)
        void rebuildLocal(
          planRef.current.stops.filter((row) => row.key !== stopKey),
          stop ? tr('removedTitle', { title: stop.title }) : tr('removedStop'),
        )
      },

      moveStop: (stopKey, direction) => {
        const stops = [...planRef.current.stops]
        const index = stops.findIndex((stop) => stop.key === stopKey)
        const target = index + direction
        if (index < 0 || target < 0 || target >= stops.length) return
        const [row] = stops.splice(index, 1)
        stops.splice(target, 0, row)
        void rebuildLocal(stops, tr('movedTitle', { title: row.title }))
      },

      reorderStop: (fromKey, toKey) => {
        if (fromKey === toKey) return
        const stops = [...planRef.current.stops]
        const from = stops.findIndex((stop) => stop.key === fromKey)
        const to = stops.findIndex((stop) => stop.key === toKey)
        if (from < 0 || to < 0) return
        const [row] = stops.splice(from, 1)
        stops.splice(to, 0, row)
        void rebuildLocal(stops, tr('movedTitle', { title: row.title }))
      },

      patchStop: (stopKey, patch) => {
        const stops = planRef.current.stops.map((stop) =>
          stop.key === stopKey ? { ...stop, ...patch, origin: 'manual' as const } : stop,
        )
        setPlan((prev) => ({ ...prev, stops }))
        planRef.current = { ...planRef.current, stops }
        if (patchTimer.current) window.clearTimeout(patchTimer.current)
        patchTimer.current = window.setTimeout(() => {
          void rebuildLocal(planRef.current.stops, 'Zmieniono godziny')
        }, 450)
      },

      replaceStops: async (stops, timeFrom, timeTo) => {
        const patch: Partial<FreeTime> = {}
        if (timeFrom) patch.timeFrom = timeFrom.slice(0, 5)
        if (timeTo) patch.timeTo = timeTo.slice(0, 5)
        if (patch.timeFrom || patch.timeTo) setFreeTime(patch)
        return rebuildLocal(stops, tr('agentSaved'))
      },

      clear: () => {
        seqRef.current += 1
        abortRef.current?.abort()
        setPlan((prev) => ({
          ...EMPTY_PLAN,
          undo: prev.stops.length > 0 ? snapshotOf(prev) : null,
          lastChange: 'Wyczyszczono plan',
        }))
      },

      undo: () => {
        seqRef.current += 1
        abortRef.current?.abort()
        setPlan((prev) =>
          prev.undo
            ? {
                ...EMPTY_PLAN,
                ...prev.undo,
                undo: null,
                lastChange: tr('planUndone'),
              }
            : prev,
        )
      },
    }
  }, [runServer, rebuildLocal, setFreeTime])

  const planStopKeys = useMemo(() => new Set(plan.stops.map((stop) => stop.key)), [plan.stops])

  useEffect(() => {
    if (persistTarget.current === 'blocked') return
    const entry: SavedDay = {
      date: freeTime.date,
      timeFrom: freeTime.timeFrom,
      timeTo: freeTime.timeTo,
      start: freeTime.start,
      stops: plan.stops,
    }
    setSavedDays((prev) => {
      const next = withDay(prev, freeTime.date, plan.stops.length > 0 ? entry : null)
      if (next === prev) return prev
      persistLibrary(next)
      return next
    })
  }, [freeTime.date, freeTime.timeFrom, freeTime.timeTo, freeTime.start, plan.stops, persistLibrary])

  const value = useMemo<DayPlannerApi>(
    () => ({
      freeTime,
      setFreeTime,
      savedDays,
      plan,
      weather,
      profile,
      reloadProfile,
      saveAccessibility,
      planStopKeys,
      actions,
    }),
    [freeTime, setFreeTime, savedDays, plan, weather, profile, reloadProfile, saveAccessibility, planStopKeys, actions],
  )

  return <DayPlannerContext.Provider value={value}>{children}</DayPlannerContext.Provider>
}
