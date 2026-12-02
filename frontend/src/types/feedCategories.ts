import type { EventType } from './event'

/** Wspólne chipy dla wydarzeń i atrakcji OSM — można zaznaczyć wiele naraz (OR). */
export type FeedCategory = {
  id: string
  label: string
  eventTypes?: EventType[]
  attractionKinds?: string[]
}

/**
 * Pełna lista: każdy typ wydarzenia + każdy kind atrakcji z OSM osobno
 * (żeby dało się dowolnie łączyć, np. Park + Muzeum + Koncert).
 */
export const FEED_CATEGORIES: FeedCategory[] = [
  // — wydarzenia —
  { id: 'ev-koncert', label: 'Koncerty', eventTypes: ['koncert'] },
  { id: 'ev-spektakl', label: 'Spektakle', eventTypes: ['spektakl'] },
  { id: 'ev-film', label: 'Film', eventTypes: ['film'] },
  { id: 'ev-festiwal', label: 'Festiwale', eventTypes: ['festiwal'] },
  { id: 'ev-wystawa', label: 'Wystawy', eventTypes: ['wystawa'] },
  { id: 'ev-warsztat', label: 'Warsztaty', eventTypes: ['warsztat'] },
  { id: 'ev-spotkanie', label: 'Spotkania', eventTypes: ['spotkanie'] },
  { id: 'ev-sport', label: 'Sport', eventTypes: ['sport'] },
  { id: 'ev-spacer', label: 'Spacery', eventTypes: ['spacer'] },
  { id: 'ev-rodzinne', label: 'Rodzinne', eventTypes: ['rodzinne'] },
  { id: 'ev-inne', label: 'Inne', eventTypes: ['inne'] },
  // — atrakcje OSM —
  { id: 'at-kawiarnia', label: 'Kawiarnie', attractionKinds: ['kawiarnia'] },
  { id: 'at-restauracja', label: 'Restauracje', attractionKinds: ['restauracja'] },
  { id: 'at-muzeum', label: 'Muzea', attractionKinds: ['muzeum'] },
  { id: 'at-galeria', label: 'Galerie', attractionKinds: ['galeria'] },
  { id: 'at-kino', label: 'Kina', attractionKinds: ['kino'] },
  { id: 'at-teatr', label: 'Teatry', attractionKinds: ['teatr'] },
  { id: 'at-dom-kultury', label: 'Domy kultury', attractionKinds: ['dom_kultury'] },
  { id: 'at-klub', label: 'Kluby sąsiedzkie', attractionKinds: ['klub_sasiedzki'] },
  { id: 'at-park', label: 'Parki', attractionKinds: ['park'] },
  { id: 'at-widok', label: 'Punkty widokowe', attractionKinds: ['punkt_widokowy'] },
  { id: 'at-biblioteka', label: 'Biblioteki', attractionKinds: ['biblioteka'] },
  { id: 'at-sport', label: 'Obiekty sportowe', attractionKinds: ['obiekt_sportowy'] },
  { id: 'at-basen', label: 'Baseny', attractionKinds: ['basen'] },
  { id: 'at-lodowisko', label: 'Lodowiska', attractionKinds: ['lodowisko'] },
  { id: 'at-kregle', label: 'Kręgle', attractionKinds: ['kregle'] },
  { id: 'at-trampoliny', label: 'Park trampolin', attractionKinds: ['trampoliny'] },
  { id: 'at-escape', label: 'Escape room', attractionKinds: ['escape_room'] },
  { id: 'at-zoo', label: 'Zoo', attractionKinds: ['zoo'] },
  { id: 'at-akwarium', label: 'Akwaria', attractionKinds: ['akwarium'] },
  { id: 'at-atrakcja', label: 'Atrakcje turystyczne', attractionKinds: ['atrakcja'] },
]

export function resolveCategoryFilters(selectedIds: ReadonlySet<string>): {
  eventTypes: EventType[]
  attractionKinds: string[]
} {
  if (selectedIds.size === 0) {
    return { eventTypes: [], attractionKinds: [] }
  }

  const eventTypes = new Set<EventType>()
  const attractionKinds = new Set<string>()

  for (const category of FEED_CATEGORIES) {
    if (!selectedIds.has(category.id)) continue
    for (const type of category.eventTypes ?? []) eventTypes.add(type)
    for (const kind of category.attractionKinds ?? []) attractionKinds.add(kind)
  }

  return {
    eventTypes: [...eventTypes],
    attractionKinds: [...attractionKinds],
  }
}
