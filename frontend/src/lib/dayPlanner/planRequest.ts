import { toLocalIsoDate } from '../../api'
import type { ModifierId, PlanRequestBody } from '../../types/dayPlan'
import type { ProfilePreferences } from '../../types/user'
import { formatHm } from '../rebuildPlanTimeline'
import type { RouteMobility } from '../rebuildPlanTimeline'
import type { FreeTime } from './types'
import { loadGuestProfile } from '../profileCookie'

export const DEFAULT_START = {
  lat: 54.352,
  lon: 18.6466,
  name: 'Centrum Gdańska',
  source: 'default' as const,
}

/** Domyślne okno: dziś od teraz (w górę do pełnego kwadransa), inny dzień 10:00–22:00. */
export function defaultWindow(date: string, now = new Date()): { timeFrom: string; timeTo: string } {
  if (date !== toLocalIsoDate(now)) return { timeFrom: '10:00', timeTo: '22:00' }
  const minutes = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 15) * 15
  if (minutes >= 21 * 60) {
    return { timeFrom: formatHm(Math.min(minutes, 23 * 60)), timeTo: '23:45' }
  }
  return { timeFrom: formatHm(Math.max(minutes, 6 * 60)), timeTo: '22:00' }
}

export function defaultFreeTime(): FreeTime {
  const date = toLocalIsoDate()
  return {
    date,
    ...defaultWindow(date),
    windowTouched: false,
    start: { ...DEFAULT_START },
    radiusKm: 5,
    budget: null,
    mobility: loadGuestProfile().no_transfers ? { max_transfers: 0 } : {},
    withKids: false,
  }
}

/** Profil z ankiety w formie, którą przyjmie backend (albo nic, gdy pusty / pominięty). */
export function profileForRequest(profile: ProfilePreferences): ProfilePreferences | undefined {
  if (profile.profile_skipped) return undefined
  const hasAny =
    profile.age_range != null ||
    profile.interests.length > 0 ||
    profile.accessibility_needs.length > 0 ||
    profile.preferred_transport != null ||
    profile.discounts.length > 0
  if (!hasAny) return undefined
  // backend przyjmuje 0 albo co najmniej 3 zainteresowania
  return { ...profile, interests: profile.interests.length >= 3 ? profile.interests : [] }
}

/** Te same reguły co backend (profile_mapping.py), żeby ręczne przeliczanie tras dawało te same trasy. */
export function mobilityForRoutes(profile: ProfilePreferences, freeTime: FreeTime): RouteMobility {
  const result: RouteMobility = {}
  if (!profile.profile_skipped) {
    const needs = new Set(profile.accessibility_needs)
    if (needs.has('wózek')) {
      result.wheelchair = true
      result.walk_speed = 'slow'
      result.max_walk_m = 400
      result.max_transfers = 1
    } else if (needs.has('mobilnosc') || needs.has('bez_schodow')) {
      result.walk_speed = 'slow'
      result.max_walk_m = 500
      result.max_transfers = 1
    }
    if (!freeTime.mobility.mode) {
      if (profile.preferred_transport === 'pieszo') result.mode = 'walk'
      else if (profile.preferred_transport === 'rower') result.mode = 'bike'
      else if (profile.preferred_transport === 'samochod') result.mode = 'car'
    }
  }
  if (freeTime.mobility.max_transfers != null) {
    result.max_transfers = freeTime.mobility.max_transfers
  }
  if (freeTime.mobility.mode) {
    result.mode = freeTime.mobility.mode
  }
  return result
}

export function buildPlanRequest(
  freeTime: FreeTime,
  profile: ProfilePreferences,
  options: { modifiers: ModifierId[]; keep: string[]; exclude: string[] },
): PlanRequestBody {
  const body: PlanRequestBody = {
    start: { lat: freeTime.start.lat, lon: freeTime.start.lon, name: freeTime.start.name },
    date: freeTime.date,
    time_from: freeTime.timeFrom,
    time_to: freeTime.timeTo,
    weather_aware: true,
    include_attractions: true,
    modifiers: options.modifiers,
    keep_event_ids: options.keep,
    exclude_event_ids: options.exclude,
  }
  if (freeTime.budget != null) body.budget = freeTime.budget
  if (freeTime.withKids) body.audience = ['dzieci', 'rodziny']
  // tylko pola ustawione jawnie — inaczej nadpisałyby ustawienia wynikające z profilu
  if (freeTime.mobility.max_transfers != null || freeTime.mobility.mode) {
    body.mobility = {
      ...(freeTime.mobility.max_transfers != null ? { max_transfers: freeTime.mobility.max_transfers } : {}),
      ...(freeTime.mobility.mode ? { mode: freeTime.mobility.mode } : {}),
    }
  }
  // zachowane punkty muszą się zmieścić (domyślnie planer bierze 3, przy 60+ dwa)
  if (options.keep.length >= 2) body.max_items = Math.min(6, options.keep.length + 1)
  const requestProfile = profileForRequest(profile)
  if (requestProfile) body.profile = requestProfile
  return body
}
