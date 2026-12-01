const EARTH_M = 6_371_000
const FIRST_HOP_M = 1800
const NEXT_HOP_M = 900
const FAR_WALK_MIN = 25

export function walkMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * EARTH_M * Math.asin(Math.sqrt(a)) * 1.25)
}

export function walkMinutes(meters: number): number {
  return Math.max(1, Math.ceil(meters / 80))
}

export function isFarWalk(minutes: number): boolean {
  return minutes >= FAR_WALK_MIN
}

export type WalkPoint = {
  id: string
  title: string
  lat: number
  lon: number
  stay: string
}

export type WalkHop = {
  point: WalkPoint
  minutes: number
}

/** Łańcuch miejsc, w którym każde kolejne jest krótkim spacerem od poprzedniego. */
export function buildWalkRoute(origin: { lat: number; lon: number }, points: WalkPoint[]): WalkHop[] {
  const used = new Set<string>()
  const hops: WalkHop[] = []
  let lat = origin.lat
  let lon = origin.lon

  while (hops.length < 4) {
    const limit = hops.length === 0 ? FIRST_HOP_M : NEXT_HOP_M
    let best: WalkPoint | null = null
    let bestMeters = Infinity
    for (const point of points) {
      if (used.has(point.id)) continue
      const meters = walkMeters(lat, lon, point.lat, point.lon)
      if (meters <= limit && meters < bestMeters) {
        best = point
        bestMeters = meters
      }
    }
    if (!best) break
    used.add(best.id)
    hops.push({ point: best, minutes: walkMinutes(bestMeters) })
    lat = best.lat
    lon = best.lon
  }
  return hops.length >= 2 ? hops : []
}

export function formatWalkRoute(originLabel: string, hops: WalkHop[]): string {
  if (hops.length < 2) {
    return (
      `Trasa spaceru: brak zwartej trasy od ${originLabel}. ` +
      `Obiekty są za daleko od siebie. Zaproponuj jeden najbliższy park albo zapytaj o inną okolicę.`
    )
  }
  const lines = hops.map((hop, index) => {
    const leg = index === 0 ? `pieszo ${hop.minutes} min` : `pieszo ${hop.minutes} min od poprzedniego`
    return `${index + 1}. ${hop.point.id} | ${hop.point.title} | ${leg} | ${hop.point.stay}`
  })
  const total = hops.reduce((sum, hop) => sum + hop.minutes, 0)
  return (
    `Trasa spaceru od ${originLabel} (dodaj w tej kolejności, nie wstawiaj między nie dalekich punktów):\n` +
    `${lines.join('\n')}\nSuma dojść pieszo ok. ${total} min.`
  )
}
