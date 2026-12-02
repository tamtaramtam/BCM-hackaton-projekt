import type { MessageKey } from '../i18n/messages'

export type TourStepId = 'freeTime' | 'plan' | 'assistant' | 'feed' | 'filters' | 'settings'

export type TourStep = {
  id: TourStepId
  /** Selektor celu: [data-tour="…"] */
  target: string
  titleKey: MessageKey
  bodyKey: MessageKey
}

const STORAGE_PREFIX = 'gdansk-tour:'
/** Gość bez konta / bez cookies — wspólny klucz w localStorage tej przeglądarki. */
export const TOUR_GUEST_ID = 'guest'

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'freeTime',
    target: '[data-tour="freeTime"]',
    titleKey: 'tourTitleFreeTime',
    bodyKey: 'tourStepFreeTime',
  },
  {
    id: 'plan',
    target: '[data-tour="plan"]',
    titleKey: 'tourTitlePlan',
    bodyKey: 'tourStepPlan',
  },
  {
    id: 'assistant',
    target: '[data-tour="assistant"]',
    titleKey: 'tourTitleAssistant',
    bodyKey: 'tourStepAssistant',
  },
  {
    id: 'feed',
    target: '[data-tour="feed"]',
    titleKey: 'tourTitleFeed',
    bodyKey: 'tourStepFeed',
  },
  {
    id: 'filters',
    target: '[data-tour="filters"]',
    titleKey: 'tourTitleFilters',
    bodyKey: 'tourStepFilters',
  },
  {
    id: 'settings',
    target: '[data-tour="settings"]',
    titleKey: 'tourTitleSettings',
    bodyKey: 'tourStepSettings',
  },
]

function storageKey(subjectId: string): string {
  return `${STORAGE_PREFIX}${subjectId || TOUR_GUEST_ID}`
}

/** Id podmiotu touru: zalogowany user albo gość. */
export function tourSubjectId(userId?: string | null): string {
  return userId?.trim() ? userId : TOUR_GUEST_ID
}

export function hasSeenTour(subjectId: string): boolean {
  try {
    return localStorage.getItem(storageKey(subjectId)) === '1'
  } catch {
    return false
  }
}

export function markTourSeen(subjectId: string): void {
  try {
    localStorage.setItem(storageKey(subjectId), '1')
  } catch {
    /* private mode */
  }
}

export function clearTourSeen(subjectId: string): void {
  try {
    localStorage.removeItem(storageKey(subjectId))
  } catch {
    /* private mode */
  }
}
