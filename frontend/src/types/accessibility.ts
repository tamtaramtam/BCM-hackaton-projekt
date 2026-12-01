export type BarrierStatus = 'available' | 'limited' | 'barrier' | 'unknown'

export type BarrierItem = {
  key: string
  label: string
  status: BarrierStatus
  text: string
}

export type AccessibilitySummary = {
  has_data: boolean
  core: BarrierItem[]
  extras: BarrierItem[]
  raw?: string | null
  source_name?: string | null
}

const MISSING = 'brak danych'

/** Uczciwy fallback, gdy rekord nie ma gotowego obiektu accessibility z backendu. */
export function fallbackAccessibility(
  raw?: string | null,
  sourceName?: string | null,
): AccessibilitySummary {
  return {
    has_data: false,
    core: [
      { key: 'stairs', label: 'Schody / wejście', status: 'unknown', text: MISSING },
      { key: 'elevator', label: 'Winda', status: 'unknown', text: MISSING },
      { key: 'toilet', label: 'Toaleta', status: 'unknown', text: MISSING },
      { key: 'hearing_loop', label: 'Pętla indukcyjna', status: 'unknown', text: MISSING },
    ],
    extras: [],
    raw: raw?.trim() || null,
    source_name: sourceName ?? null,
  }
}

export function statusOf(summary: AccessibilitySummary | null | undefined, key: string): BarrierStatus {
  if (!summary) return 'unknown'
  const coreHit = summary.core.find((item) => item.key === key)
  if (coreHit) return coreHit.status
  const extraHit = summary.extras.find((item) => item.key === key)
  return extraHit?.status ?? 'unknown'
}

export function hasConfirmedMobilityBarrier(summary: AccessibilitySummary | null | undefined): boolean {
  if (!summary) return false
  return (
    statusOf(summary, 'wheelchair') === 'barrier' ||
    statusOf(summary, 'stairs') === 'barrier' ||
    statusOf(summary, 'elevator') === 'barrier'
  )
}

export function isConfirmedStepFree(summary: AccessibilitySummary | null | undefined): boolean {
  if (!summary || hasConfirmedMobilityBarrier(summary)) return false
  return statusOf(summary, 'stairs') === 'available' || statusOf(summary, 'wheelchair') === 'available'
}
