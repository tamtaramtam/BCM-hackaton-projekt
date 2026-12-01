import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Event } from '../../types/event'
import type { SearchArea } from '../../types/user'

const FALLBACK_CENTER: L.LatLngExpression = [54.352, 18.6466]
const MIN_KM = 1
const MAX_KM = 25

type RangeMapProps = {
  area: SearchArea
  events: Event[]
  eventsWithoutLocation: number
  saveError: string | null
  onRadiusChange: (radiusKm: number) => void
  onRadiusCommit: (radiusKm: number) => void
}

export function RangeMap({
  area,
  events,
  eventsWithoutLocation,
  saveError,
  onRadiusChange,
  onRadiusCommit,
}: RangeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const markerRef = useRef<L.CircleMarker | null>(null)
  const eventsLayerRef = useRef<L.LayerGroup | null>(null)
  const hasSavedLocation = area.latitude !== null && area.longitude !== null
  const center = useMemo<L.LatLngExpression>(
    () => {
      if (area.latitude !== null && area.longitude !== null) {
        return [area.latitude, area.longitude]
      }
      return FALLBACK_CENTER
    },
    [area.latitude, area.longitude],
  )
  const radiusKm = area.radius_km
  const locationLabel = hasSavedLocation
    ? [area.street, area.district].filter(Boolean).join(', ')
    : 'Nie ustawiono lokalizacji — mapa pokazuje centrum Gdańska'

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: FALLBACK_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map)

    mapRef.current = map
    eventsLayerRef.current = L.layerGroup().addTo(map)

    const resizeObserver = new ResizeObserver(() => map.invalidateSize())
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      circleRef.current = null
      markerRef.current = null
      eventsLayerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const radiusMeters = radiusKm * 1000
    if (!circleRef.current) {
      circleRef.current = L.circle(center, {
        radius: radiusMeters,
        color: '#2f6fed',
        weight: 2,
        fillColor: '#2f6fed',
        fillOpacity: 0.18,
      }).addTo(map)
    } else {
      circleRef.current.setLatLng(center)
      circleRef.current.setRadius(radiusMeters)
    }

    if (!markerRef.current) {
      markerRef.current = L.circleMarker(center, {
        radius: 7,
        color: '#0b1f3a',
        weight: 2,
        fillColor: '#2f6fed',
        fillOpacity: 1,
      }).addTo(map)
    } else {
      markerRef.current.setLatLng(center)
    }

    map.fitBounds(circleRef.current.getBounds(), {
      padding: [18, 18],
      maxZoom: 14,
      animate: false,
    })
  }, [center, radiusKm])

  useEffect(() => {
    const layer = eventsLayerRef.current
    if (!layer) return

    layer.clearLayers()
    events.forEach((event) => {
      const { latitude, longitude } = event.location
      if (latitude == null || longitude == null) return

      const marker = L.circleMarker([latitude, longitude], {
        radius: 5,
        color: '#9e0c24',
        weight: 1,
        fillColor: '#c8102e',
        fillOpacity: 0.9,
      })
      const tooltip = document.createElement('span')
      tooltip.textContent = event.title
      marker.bindTooltip(tooltip)
      marker.addTo(layer)
    })
  }, [events])

  return (
    <div className="range-map">
      <div className="range-map__controls">
        <label className="range-map__slider" htmlFor="range-km">
          <span>
            Zasięg: <strong>{radiusKm} km</strong>
          </span>
          <input
            id="range-km"
            type="range"
            min={MIN_KM}
            max={MAX_KM}
            step={1}
            value={radiusKm}
            onChange={(event) => {
              const nextRadius = Number(event.target.value)
              onRadiusChange(nextRadius)
            }}
            onPointerUp={(event) => onRadiusCommit(Number(event.currentTarget.value))}
            onKeyUp={(event) => onRadiusCommit(Number(event.currentTarget.value))}
          />
        </label>
        <p className="range-map__hint" title={locationLabel}>
          {locationLabel} · {events.length} wydarzeń na stronie w zasięgu
          {eventsWithoutLocation > 0
            ? ` · pominięto ${eventsWithoutLocation} bez lokalizacji`
            : ''}
        </p>
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
      </div>
      <div className="range-map__canvas" ref={containerRef} />
    </div>
  )
}
