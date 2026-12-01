import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Event } from '../../types/event'
import { EVENT_TYPE_LABELS } from '../../types/eventLabels'
import { formatEventDate, formatEventPrice } from '../../lib/eventFormatting'

const FALLBACK_CENTER: L.LatLngTuple = [54.352, 18.6466] // Gdańsk
const MIN_KM = 1
const MAX_KM = 25
const DEFAULT_KM = 5

type RangeMapProps = {
  events: Event[]
}

function distanceInKm(
  first: L.LatLngTuple,
  second: L.LatLngTuple,
): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const latitudeDelta = radians(second[0] - first[0])
  const longitudeDelta = radians(second[1] - first[1])
  const value = Math.min(
    1,
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(first[0])) *
      Math.cos(radians(second[0])) *
      Math.sin(longitudeDelta / 2) ** 2,
  )
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
}

const eventIcon = L.divIcon({
  className: 'map-pin',
  html: '<span class="map-pin__dot"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

const selectedEventIcon = L.divIcon({
  className: 'map-pin map-pin--active',
  html: '<span class="map-pin__dot"></span>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
})

export function RangeMap({ events }: RangeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const markerRef = useRef<L.CircleMarker | null>(null)
  const eventMarkersRef = useRef<L.LayerGroup | null>(null)
  const [radiusKm, setRadiusKm] = useState(DEFAULT_KM)
  const [center, setCenter] = useState<L.LatLngTuple>(FALLBACK_CENTER)
  const [locationLabel, setLocationLabel] = useState(() =>
    navigator.geolocation
      ? 'Sprawdzamy Twoją lokalizację…'
      : 'Lokalizacja niedostępna — pokazujemy centrum Gdańska',
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const nearbyEvents = useMemo(
    () =>
      events.filter((event) => {
        const { latitude, longitude } = event.location
        if (latitude == null || longitude == null) return false
        return (
          distanceInKm(center, [latitude, longitude]) <= radiusKm
        )
      }),
    [center, events, radiusKm],
  )
  const activeSelectedId = nearbyEvents.some((event) => event.id === selectedId)
    ? selectedId
    : null

  useEffect(() => {
    if (!navigator.geolocation) return

    let active = true

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!active) return
        const next: L.LatLngTuple = [
          position.coords.latitude,
          position.coords.longitude,
        ]
        setCenter(next)
        setLocationLabel('W pobliżu Twojej lokalizacji')
      },
      (error) => {
        if (!active) return
        setLocationLabel(
          error.code === error.PERMISSION_DENIED
            ? 'Lokalizacja niedostępna — pokazujemy centrum Gdańska'
            : 'Nie udało się ustalić lokalizacji — pokazujemy centrum Gdańska',
        )
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: FALLBACK_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)

    mapRef.current = map
    eventMarkersRef.current = L.layerGroup().addTo(map)

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      circleRef.current = null
      markerRef.current = null
      eventMarkersRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const radiusMeters = radiusKm * 1000

    if (!circleRef.current) {
      circleRef.current = L.circle(center, {
        radius: radiusMeters,
        color: '#176b4a',
        weight: 2,
        fillColor: '#176b4a',
        fillOpacity: 0.12,
      }).addTo(map)
    } else {
      circleRef.current.setLatLng(center)
      circleRef.current.setRadius(radiusMeters)
    }

    if (!markerRef.current) {
      markerRef.current = L.circleMarker(center, {
        radius: 8,
        color: '#19372b',
        weight: 3,
        fillColor: '#d49a46',
        fillOpacity: 1,
      }).addTo(map)
    } else {
      markerRef.current.setLatLng(center)
    }

    map.setView(center, map.getZoom(), { animate: false })
    const bounds = circleRef.current.getBounds()
    map.fitBounds(bounds, { padding: [18, 18], maxZoom: 14, animate: false })
  }, [center, radiusKm])

  useEffect(() => {
    const map = mapRef.current
    const markers = eventMarkersRef.current
    if (!map || !markers) return

    markers.clearLayers()

    for (const event of nearbyEvents) {
      const { latitude, longitude } = event.location
      if (latitude == null || longitude == null) continue

      const isSelected = event.id === activeSelectedId
      const marker = L.marker([latitude, longitude], {
        icon: isSelected ? selectedEventIcon : eventIcon,
        title: event.title,
      })
      const popup = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = event.title
      popup.append(title)
      if (event.location.district) {
        const district = document.createElement('div')
        district.textContent = event.location.district
        popup.append(district)
      }
      marker.bindPopup(popup)
      marker.on('click', () => setSelectedId(event.id))
      marker.addTo(markers)

      if (isSelected) {
        marker.openPopup()
        map.panTo([latitude, longitude], { animate: false })
      }
    }
  }, [activeSelectedId, nearbyEvents])

  return (
    <div className="range-map">
      <div className="range-map__controls">
        <label className="range-map__slider" htmlFor="range-km">
          <span className="range-map__slider-heading">
            <span>Wybierz zasięg</span>
            <strong>{radiusKm} km</strong>
          </span>
          <input
            id="range-km"
            type="range"
            min={MIN_KM}
            max={MAX_KM}
            step={1}
            value={radiusKm}
            aria-valuetext={`Promień ${radiusKm} kilometrów`}
            onChange={(event) => {
              setRadiusKm(Number(event.target.value))
            }}
          />
        </label>
        <p className="range-map__hint" role="status">{locationLabel}</p>
      </div>
      <div className="range-map__body">
        <div
          className="range-map__canvas"
          ref={containerRef}
          role="region"
          aria-label="Mapa wydarzeń w wybranym zasięgu"
        />
        <aside className="range-map__events" aria-labelledby="range-events-title">
          <header className="range-map__events-head">
            <h2 id="range-events-title">Wydarzenia w okolicy</h2>
            <p className="range-map__events-count" aria-live="polite">
              {nearbyEvents.length}{' '}
              {nearbyEvents.length === 1 ? 'wydarzenie' : 'wydarzeń'}
            </p>
          </header>
          <div className="range-map__events-list">
            {nearbyEvents.length === 0 ? (
              <p className="range-map__empty" role="status">
                Nie znaleźliśmy wydarzeń z lokalizacją w tym zasięgu. Spróbuj zwiększyć promień.
              </p>
            ) : (
              nearbyEvents.map((event) => {
                const active = event.id === activeSelectedId
                return (
                  <button
                    className={`range-event ${active ? 'is-active' : ''}`}
                    type="button"
                    key={event.id}
                    onClick={() => setSelectedId(event.id)}
                    aria-pressed={active}
                  >
                    <span className="range-event__type">
                      {EVENT_TYPE_LABELS[event.specification.event_type]}
                    </span>
                    <strong className="range-event__title">{event.title}</strong>
                    <span className="range-event__meta">
                      {formatEventDate(event)}
                    </span>
                    <span className="range-event__meta">
                      {event.location.district ?? event.location.name ?? 'Miejsce do ustalenia'}
                    </span>
                    <span className="range-event__price">{formatEventPrice(event)}</span>
                  </button>
                )
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
