import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { DEFAULT_MAP_RANGE, type MapRange } from '../../types/mapRange'

const MIN_KM = 1
const MAX_KM = 25

type RangeMapProps = {
  value: MapRange
  onChange: (next: MapRange) => void
}

export function RangeMap({ value, onChange }: RangeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const markerRef = useRef<L.CircleMarker | null>(null)
  const onChangeRef = useRef(onChange)
  const valueRef = useRef(value)
  const [geoTried, setGeoTried] = useState(false)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    valueRef.current = value
  }, [value])

  useEffect(() => {
    if (geoTried || !navigator.geolocation) return
    setGeoTried(true)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        onChangeRef.current({
          ...valueRef.current,
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          label: 'Twoja lokalizacja',
        })
      },
      () => {
        onChangeRef.current({
          ...valueRef.current,
          label: 'Centrum Gdańska (brak zgody na lokalizację)',
        })
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }, [geoTried])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [DEFAULT_MAP_RANGE.lat, DEFAULT_MAP_RANGE.lon],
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

    const center: L.LatLngExpression = [value.lat, value.lon]
    const radiusMeters = value.radiusKm * 1000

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
  }, [value.lat, value.lon, value.radiusKm])

  return (
    <div className="range-map">
      <div className="range-map__controls">
        <label className="range-map__slider" htmlFor="range-km">
          <span>
            Zasięg: <strong>{value.radiusKm} km</strong>
          </span>
          <input
            id="range-km"
            type="range"
            min={MIN_KM}
            max={MAX_KM}
            step={1}
            value={value.radiusKm}
            onChange={(event) =>
              onChange({ ...value, radiusKm: Number(event.target.value) })
            }
          />
        </label>
        <p className="range-map__hint">{value.label}</p>
      </div>
      <div className="range-map__canvas" ref={containerRef} />
    </div>
  )
}
