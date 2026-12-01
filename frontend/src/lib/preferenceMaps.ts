import type { AgeRange, Interest } from '../types/user'

/** Interests z ankiety → typy wydarzeń API. */
export function interestsToEventTypes(interests: Interest[]): string[] {
  const map: Partial<Record<Interest, string[]>> = {
    muzyka: ['koncert', 'festiwal'],
    sport: ['sport'],
    kultura: ['spektakl', 'wystawa', 'koncert'],
    rodzina: ['rodzinne'],
    film: ['film'],
    teatr: ['spektakl'],
    wystawy: ['wystawa'],
    muzea: ['wystawa'],
    galerie: ['wystawa'],
    warsztaty: ['warsztat'],
    festiwale: ['festiwal'],
    spacery: ['spacer'],
    edukacja: ['warsztat', 'spotkanie'],
    spotkania: ['spotkanie'],
    rekodzielo: ['warsztat'],
    rozrywka: ['koncert', 'film', 'festiwal'],
  }
  return [...new Set(interests.flatMap((i) => map[i] ?? []))]
}

/** Interests → kind atrakcji OSM. */
export function interestsToAttractionKinds(interests: Interest[]): string[] {
  const map: Partial<Record<Interest, string[]>> = {
    muzea: ['muzeum'],
    galerie: ['galeria'],
    wystawy: ['muzeum', 'galeria'],
    kultura: ['muzeum', 'galeria', 'teatr'],
    teatr: ['teatr'],
    film: ['kino'],
    parki: ['park'],
    natura: ['park', 'ogrod'],
    baseny: ['basen'],
    zoo: ['zoo'],
    biblioteki: ['biblioteka'],
    widoki: ['punkt_widokowy'],
    spacery: ['park', 'punkt_widokowy'],
    sport: ['basen', 'silownia'],
    edukacja: ['muzeum', 'biblioteka'],
    rodzina: ['zoo', 'park', 'muzeum'],
    jedzenie: ['kawiarnia', 'restauracja', 'bar', 'pub', 'fast_food', 'lody', 'ogrod_piwny'],
  }
  return [...new Set(interests.flatMap((i) => map[i] ?? []))]
}

/** Przedział wieku → preferowane / unikane audience tagów wydarzeń. */
export function audienceForAge(age: AgeRange | null | undefined): {
  prefer: string[]
  avoidExclusive: string[]
} {
  switch (age) {
    case 'under_18':
      return {
        prefer: ['dzieci', 'rodziny', 'mlodziez', 'wszyscy'],
        avoidExclusive: ['dorosli', 'seniorzy'],
      }
    case '18_25':
      return {
        prefer: ['mlodziez', 'studenci', 'wszyscy', 'dorosli'],
        avoidExclusive: ['dzieci'],
      }
    case '26_40':
      return {
        prefer: ['dorosli', 'rodziny', 'wszyscy', 'studenci'],
        avoidExclusive: [],
      }
    case '41_59':
      return {
        prefer: ['dorosli', 'rodziny', 'wszyscy', 'seniorzy'],
        avoidExclusive: ['dzieci'],
      }
    case '60_plus':
      return {
        prefer: ['seniorzy', 'dorosli', 'wszyscy'],
        avoidExclusive: ['dzieci', 'mlodziez'],
      }
    default:
      return { prefer: ['wszyscy'], avoidExclusive: [] }
  }
}

const EVENT_TYPES = new Set([
  'koncert',
  'spektakl',
  'wystawa',
  'warsztat',
  'spotkanie',
  'sport',
  'rodzinne',
  'film',
  'festiwal',
  'spacer',
  'inne',
])

const ATTRACTION_KINDS = new Set([
  'muzeum',
  'galeria',
  'zoo',
  'akwarium',
  'punkt_widokowy',
  'atrakcja',
  'biblioteka',
  'park',
  'basen',
  'lodowisko',
  'obiekt_sportowy',
  'escape_room',
  'kregle',
  'trampoliny',
  'kawiarnia',
  'restauracja',
  'bar',
  'pub',
  'fast_food',
  'lody',
  'ogrod_piwny',
])

/** Aliasy z mowy → twarde type wydarzeń i kind atrakcji. */
const CATEGORY_ALIASES: Record<string, { events: string[]; attractions: string[] }> = {
  park: { events: [], attractions: ['park'] },
  parki: { events: [], attractions: ['park'] },
  natura: { events: ['spacer'], attractions: ['park'] },
  spacer: { events: ['spacer'], attractions: ['park', 'punkt_widokowy'] },
  spacery: { events: ['spacer'], attractions: ['park', 'punkt_widokowy'] },
  trasa: { events: ['spacer'], attractions: ['park', 'punkt_widokowy'] },
  muzeum: { events: ['wystawa'], attractions: ['muzeum'] },
  muzea: { events: ['wystawa'], attractions: ['muzeum'] },
  galeria: { events: ['wystawa'], attractions: ['galeria'] },
  galerie: { events: ['wystawa'], attractions: ['galeria'] },
  wystawa: { events: ['wystawa'], attractions: ['muzeum', 'galeria'] },
  wystawy: { events: ['wystawa'], attractions: ['muzeum', 'galeria'] },
  teatr: { events: ['spektakl'], attractions: [] },
  spektakl: { events: ['spektakl'], attractions: [] },
  kino: { events: ['film'], attractions: [] },
  film: { events: ['film'], attractions: [] },
  koncert: { events: ['koncert'], attractions: [] },
  muzyka: { events: ['koncert', 'festiwal'], attractions: [] },
  basen: { events: [], attractions: ['basen'] },
  baseny: { events: [], attractions: ['basen'] },
  zoo: { events: [], attractions: ['zoo'] },
  biblioteka: { events: [], attractions: ['biblioteka'] },
  biblioteki: { events: [], attractions: ['biblioteka'] },
  sport: { events: ['sport'], attractions: ['basen', 'obiekt_sportowy', 'lodowisko'] },
  widok: { events: [], attractions: ['punkt_widokowy'] },
  punkt_widokowy: { events: [], attractions: ['punkt_widokowy'] },
  kawiarnia: { events: [], attractions: ['kawiarnia'] },
  kawiarnie: { events: [], attractions: ['kawiarnia'] },
  kawa: { events: [], attractions: ['kawiarnia'] },
  restauracja: { events: [], attractions: ['restauracja'] },
  restauracje: { events: [], attractions: ['restauracja'] },
  bar: { events: [], attractions: ['bar'] },
  bary: { events: [], attractions: ['bar'] },
  pub: { events: [], attractions: ['pub'] },
  puby: { events: [], attractions: ['pub'] },
  fast_food: { events: [], attractions: ['fast_food'] },
  lody: { events: [], attractions: ['lody'] },
  lodziarnia: { events: [], attractions: ['lody'] },
  jedzenie: { events: [], attractions: ['kawiarnia', 'restauracja', 'bar', 'pub', 'fast_food', 'lody', 'ogrod_piwny'] },
  ogrod_piwny: { events: [], attractions: ['ogrod_piwny'] },
}

export type CategoryFilter = {
  eventTypes: string[]
  attractionKinds: string[]
  unknown: string[]
}

/** Kategorie z toola → filtry API. Pusta lista = brak twardego cięcia po rodzaju. */
export function categoriesToFilters(raw: string[]): CategoryFilter {
  const eventTypes = new Set<string>()
  const attractionKinds = new Set<string>()
  const unknown: string[] = []

  for (const item of raw) {
    const key = item.trim().toLowerCase().replace(/\s+/g, '_')
    if (!key) continue
    const alias = CATEGORY_ALIASES[key]
    if (alias) {
      alias.events.forEach((value) => eventTypes.add(value))
      alias.attractions.forEach((value) => attractionKinds.add(value))
      continue
    }
    if (EVENT_TYPES.has(key)) {
      eventTypes.add(key)
      continue
    }
    if (ATTRACTION_KINDS.has(key)) {
      attractionKinds.add(key)
      continue
    }
    unknown.push(key)
  }

  return {
    eventTypes: [...eventTypes],
    attractionKinds: [...attractionKinds],
    unknown,
  }
}

/** Czy wydarzenie pasuje do wieku (miękki filtr). */
export function eventFitsAge(
  audience: string[] | undefined,
  age: AgeRange | null | undefined,
): boolean {
  if (!age || !audience || audience.length === 0) return true
  const { prefer, avoidExclusive } = audienceForAge(age)
  const tags = new Set(audience)
  if (tags.has('wszyscy')) return true
  const onlyAvoided =
    audience.length > 0 && audience.every((tag) => avoidExclusive.includes(tag))
  if (onlyAvoided) return false
  if (prefer.some((tag) => tags.has(tag))) return true
  // Nieznane tagi — nie odrzucaj
  return !onlyAvoided
}
