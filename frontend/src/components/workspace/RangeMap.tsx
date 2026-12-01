import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const FALLBACK_CENTER: L.LatLngExpression = [54.352, 18.6466] // Gdańsk
const MIN_KM = 1
const MAX_KM = 25
const DEFAULT_KM = 5

export function RangeMap() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const markerRef = useRef<L.CircleMarker | null>(null)
  const [radiusKm, setRadiusKm] = useState(DEFAULT_KM)
  const [center, setCenter] = useState<L.LatLngExpression>(FALLBACK_CENTER)
  const [locationLabel, setLocationLabel] = useState('Centrum Gdańska (domyślnie)')

  useEffect(() => {
    if (!navigator.geolocation) return

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: L.LatLngExpression = [
          position.coords.latitude,
          position.coords.longitude,
        ]
        setCenter(next)
        setLocationLabel('Twoja lokalizacja')
      },
      () => {
        setLocationLabel('Centrum Gdańska (brak zgody na lokalizację)')
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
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

    map.setView(center, map.getZoom(), { animate: false })
    const bounds = circleRef.current.getBounds()
    map.fitBounds(bounds, { padding: [18, 18], maxZoom: 14, animate: false })
  }, [center, radiusKm])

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
            onChange={(event) => setRadiusKm(Number(event.target.value))}
          />
        </label>
        <p className="range-map__hint">{locationLabel}</p>
      </div>
      <div className="range-map__canvas" ref={containerRef} />
    </div>
  )
}
