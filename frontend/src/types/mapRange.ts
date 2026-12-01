export type MapRange = {
  lat: number
  lon: number
  radiusKm: number
  label: string
}

export const DEFAULT_MAP_RANGE: MapRange = {
  lat: 54.352,
  lon: 18.6466,
  radiusKm: 5,
  label: 'Centrum Gdańska (domyślnie)',
}
