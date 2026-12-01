import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

type StartMapProps = {
  lat: number
  lon: number
  radiusKm?: number
  /** Kliknięcie w mapę ustawia punkt startu. */
  onPick?: (point: { lat: number; lon: number }) => void
}

/** Mała mapa punktu startu (i zasięgu szukania miejsc). Geolokalizacja tylko na żądanie — poza mapą. */
export function StartMap({ lat, lon, radiusKm, onPick }: StartMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const markerRef = useRef<L.CircleMarker | null>(null)
  const onPickRef = useRef(onPick)

  useEffect(() => {
    onPickRef.current = onPick
  }, [onPick])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center: [lat, lon],
      zoom: 13,
      scrollWheelZoom: false,
    })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    map.on('click', (event: L.LeafletMouseEvent) => {
      onPickRef.current?.({ lat: event.latlng.lat, lon: event.latlng.lng })
    })
    mapRef.current = map
    const resizeObserver = new ResizeObserver(() => map.invalidateSize())
    resizeObserver.observe(containerRef.current)
    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      circleRef.current = null
      markerRef.current = null
    }
    // mapa tworzona raz; pozycję aktualizuje efekt poniżej
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const center: L.LatLngExpression = [lat, lon]

    if (radiusKm) {
      if (!circleRef.current) {
        circleRef.current = L.circle(center, {
          radius: radiusKm * 1000,
          color: '#15549a',
          weight: 2,
          fillColor: '#15549a',
          fillOpacity: 0.12,
        }).addTo(map)
      } else {
        circleRef.current.setLatLng(center)
        circleRef.current.setRadius(radiusKm * 1000)
      }
    }

    if (!markerRef.current) {
      markerRef.current = L.circleMarker(center, {
        radius: 8,
        color: '#c8102e',
        weight: 4,
        fillColor: '#ffffff',
        fillOpacity: 1,
      }).addTo(map)
    } else {
      markerRef.current.setLatLng(center)
    }

    if (circleRef.current) {
      map.fitBounds(circleRef.current.getBounds(), { padding: [12, 12], maxZoom: 14, animate: false })
    } else {
      map.setView(center, 14, { animate: false })
    }
  }, [lat, lon, radiusKm])

  return <div className="start-map" ref={containerRef} />
}
