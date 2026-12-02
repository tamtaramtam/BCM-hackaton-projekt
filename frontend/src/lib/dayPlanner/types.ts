import type {
  DayPlanResponse,
  ModifierId,
  PlanAlternative,
  PlanItem,
  PlanStop,
  PlanTotals,
  WeatherForecast,
} from '../../types/dayPlan'
import type { AccessibilityNeed, ProfilePreferences } from '../../types/user'

export type StartPoint = {
  lat: number
  lon: number
  name: string
  source: 'default' | 'geo' | 'search' | 'map'
}

/** Środek transportu na dojazdach w planie (sesja). */
export type TravelMode = 'transit' | 'walk' | 'bike' | 'car'

/** Ustawienia dojazdu wybrane jawnie przez użytkownika (nie z profilu). */
export type MobilityOverrides = {
  max_transfers?: number
  mode?: TravelMode
}

/** „Twój wolny czas” — jedno źródło prawdy dla listy propozycji i planu. */
export type FreeTime = {
  date: string
  timeFrom: string
  timeTo: string
  /** Użytkownik zmienił godziny ręcznie — zmiana dnia ich nie nadpisze. */
  windowTouched: boolean
  start: StartPoint
  radiusKm: number
  /** Budżet na cały plan w zł; null = bez limitu, 0 = tylko za darmo. */
  budget: number | null
  mobility: MobilityOverrides
  /** Dzień z dziećmi: wydarzenia dla dzieci i rodzin, miejsca przyjazne rodzinom. */
  withKids: boolean
}

export type PlanSnapshot = {
  mode: 'empty' | 'auto' | 'manual'
  stops: PlanStop[]
  items: PlanItem[]
  alternatives: Record<string, PlanAlternative[]>
  totals: PlanTotals | null
  warnings: string[]
  summary: string | null
  modifiers: ModifierId[]
  excludeIds: string[]
}

export type PlanState = PlanSnapshot & {
  /** Punkty, które użytkownik chciał zachować, a planer ich nie zmieścił (tytuły). */
  dropped: string[]
  undo: PlanSnapshot | null
  status: 'idle' | 'loading'
  error: string | null
  /** Krótki opis ostatniej zmiany — do ogłoszeń aria-live i komunikatu w doku. */
  lastChange: string | null
}

/** Dzień z niepustym planem: konto w bazie, gość w ciasteczku. */
export type SavedDay = {
  date: string
  timeFrom: string
  timeTo: string
  start: StartPoint
  stops: PlanStop[]
}

export type WeatherState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  forecast: WeatherForecast | null
}

export type DayPlannerApi = {
  freeTime: FreeTime
  /** Zmienia kontekst. Zmiana dnia odkłada bieżący plan i otwiera plan wybranego dnia. */
  setFreeTime: (patch: Partial<FreeTime>) => boolean
  /** Dni, które mają zapisany plan. */
  savedDays: SavedDay[]
  plan: PlanState
  weather: WeatherState
  profile: ProfilePreferences
  reloadProfile: () => void
  saveAccessibility: (needs: AccessibilityNeed[], noTransfers: boolean) => void
  planStopKeys: Set<string>
  actions: {
    autoPlan: () => Promise<DayPlanResponse | null>
    /** Nowy plan z innymi propozycjami niż obecne (ręcznie wybrane zostają). */
    replan: () => Promise<DayPlanResponse | null>
    /** Dodaj propozycję z planu B jako kolejny punkt; obecne punkty zostają. */
    addAlternative: (alternative: PlanAlternative) => Promise<DayPlanResponse | null>
    setModifiers: (ids: ModifierId[], label?: string) => Promise<DayPlanResponse | null>
    swapStop: (stopKey: string, alternative: PlanAlternative) => Promise<DayPlanResponse | null>
    replaceStop: (stopKey: string) => Promise<DayPlanResponse | null>
    addStop: (stop: PlanStop, options?: { date?: string }) => void
    removeStop: (stopKey: string) => void
    moveStop: (stopKey: string, direction: -1 | 1) => void
    reorderStop: (fromKey: string, toKey: string) => void
    patchStop: (stopKey: string, patch: Partial<PlanStop>) => void
    replaceStops: (
      stops: PlanStop[],
      timeFrom?: string,
      timeTo?: string,
    ) => Promise<{ items: PlanItem[]; warnings: string[] } | null>
    clear: () => void
    undo: () => void
  }
}
