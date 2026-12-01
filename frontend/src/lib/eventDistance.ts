import type { Event } from '../types/event'
import type { SearchArea } from '../types/user'

export function distanceKm(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const toRadians = (degrees: number) => degrees * (Math.PI / 180)
  const latitudeDelta = toRadians(latitudeB - latitudeA)
  const longitudeDelta = toRadians(longitudeB - longitudeA)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(longitudeDelta / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

export function eventIsInSearchArea(event: Event, area: SearchArea): boolean {
  if (area.latitude === null || area.longitude === null) return true

  const { latitude, longitude } = event.location
  if (latitude == null || longitude == null) return false

  return (
    distanceKm(area.latitude, area.longitude, latitude, longitude) <= area.radius_km
  )
}
