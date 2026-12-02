import type { ProfilePreferences } from '../../types/user'
import type { FreeTime, TravelMode } from './types'

export const TRAVEL_MODES: TravelMode[] = ['transit', 'walk', 'bike', 'car']

/** Aktualnie wybrany / wynikający z profilu środek transportu. */
export function effectiveTravelMode(freeTime: FreeTime, profile?: ProfilePreferences | null): TravelMode {
  if (freeTime.mobility.mode) return freeTime.mobility.mode
  if (profile && !profile.profile_skipped) {
    if (profile.preferred_transport === 'pieszo') return 'walk'
    if (profile.preferred_transport === 'rower') return 'bike'
    if (profile.preferred_transport === 'samochod') return 'car'
  }
  return 'transit'
}

export function travelModeIndex(mode: TravelMode): number {
  const index = TRAVEL_MODES.indexOf(mode)
  return index >= 0 ? index : 0
}

export function travelModeFromIndex(index: number): TravelMode {
  return TRAVEL_MODES[Math.max(0, Math.min(TRAVEL_MODES.length - 1, index))] ?? 'transit'
}

/** Krótka etykieta odcinka (chip na osi / tekst uproszczony). */
export function legModeLabel(type: string | undefined, minutes?: number | null): string {
  const min = minutes ?? 0
  if (type === 'bike') return `rowerem ${min} min`
  if (type === 'car') return `samochodem ${min} min`
  if (type === 'walk') return `pieszo ${min} min`
  return `dojazd ${min} min`
}
