import type { PlanItem, PlanStop } from '../types/dayPlan'

type Point = { lat: number; lon: number }

const MAX_WAYPOINTS = 9 // Google Directions URL: origin + dest + ~9 waypoints

function pointKey(point: Point): string {
  return `${point.lat.toFixed(5)},${point.lon.toFixed(5)}`
}

function collectStops(stops: PlanStop[], items: PlanItem[]): Point[] {
  if (stops.length > 0) {
    return stops.map((stop) => ({ lat: stop.lat, lon: stop.lon }))
  }

  const fromItems: Point[] = []
  for (const item of items) {
    if (item.kind === 'event') {
      const lat = item.event.location.latitude
      const lon = item.event.location.longitude
      if (lat != null && lon != null) fromItems.push({ lat, lon })
    }
    if (item.kind === 'attraction') {
      fromItems.push({ lat: item.attraction.latitude, lon: item.attraction.longitude })
    }
  }
  return fromItems
}

/** Jedna para punktów → Google Maps Directions (np. daleki odcinek pieszy → komunikacja). */
export function buildGoogleMapsLegUrl(options: {
  from: Point
  to: Point
  travelMode?: 'transit' | 'walking' | 'driving' | 'bicycling'
}): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${options.from.lat},${options.from.lon}`,
    destination: `${options.to.lat},${options.to.lon}`,
    travelmode: options.travelMode ?? 'transit',
  })
  return `https://www.google.com/maps/dir/?${params.toString()}`
}

/** Buduje URL Google Maps Directions (transit) ze startem i punktami planu. */
export function buildGoogleMapsDirectionsUrl(options: {
  start: Point
  stops: PlanStop[]
  items: PlanItem[]
  travelMode?: 'transit' | 'walking' | 'driving'
}): string | null {
  const places = collectStops(options.stops, options.items)
  if (places.length === 0) return null

  const origin = `${options.start.lat},${options.start.lon}`
  let chain = places

  // unikaj duplikatu pierwszego punktu = start
  if (pointKey(places[0]) === pointKey(options.start)) {
    chain = places.slice(1)
  }
  if (chain.length === 0) return null

  const destinationPoint = chain[chain.length - 1]
  const middle = chain.slice(0, -1).slice(0, MAX_WAYPOINTS)
  const destination = `${destinationPoint.lat},${destinationPoint.lon}`
  const travelMode = options.travelMode ?? 'transit'

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: travelMode,
  })
  if (middle.length > 0) {
    params.set(
      'waypoints',
      middle.map((point) => `${point.lat},${point.lon}`).join('|'),
    )
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`
}
