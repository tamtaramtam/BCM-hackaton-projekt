import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Event } from '../../types/event'

type EventsMapProps = {
  events: Event[]
  selectedId: string | null
  onSelect: (id: string) => void
}

const GDANSK_CENTER: L.LatLngExpression = [54.352, 18.6466]

const markerIcon = L.divIcon({
  className: 'map-pin',
  html: '<span class="map-pin__dot"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})

const markerIconActive = L.divIcon({
  className: 'map-pin map-pin--active',
  html: '<span class="map-pin__dot"></span>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
})

export function EventsMap({ events, selectedId, onSelect }: EventsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: GDANSK_CENTER,
      zoom: 12,
      scrollWheelZoom: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)

    markersRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      markersRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const group = markersRef.current
    if (!map || !group) return

    group.clearLayers()
    const bounds: L.LatLngExpression[] = []

    for (const event of events) {
      const lat = event.location.latitude
      const lng = event.location.longitude
      if (lat == null || lng == null) continue

      const isActive = event.id === selectedId
      const marker = L.marker([lat, lng], {
        icon: isActive ? markerIconActive : markerIcon,
        title: event.title,
      })

      marker.bindPopup(
        `<strong>${event.title}</strong><br/>${event.location.district ?? ''}`,
      )
      marker.on('click', () => onSelect(event.id))
      marker.addTo(group)
      bounds.push([lat, lng])

      if (isActive) {
        marker.openPopup()
        map.panTo([lat, lng])
      }
    }

    if (bounds.length > 1 && !selectedId) {
      map.fitBounds(bounds as L.LatLngBoundsExpression, { padding: [36, 36] })
    }
  }, [events, selectedId, onSelect])

  return (
    <section className="ws-panel ws-map" aria-labelledby="map-panel-title">
      <header className="ws-panel__head">
        <h2 id="map-panel-title">Mapa</h2>
        <p className="ws-panel__meta">Lokalizacje wydarzeń</p>
      </header>
      <div className="ws-map__canvas" ref={containerRef} />
    </section>
  )
}
