import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export type FeedMapPoint = {
  id: string
  lat: number
  lon: number
  label: string
  variant: 'event' | 'place'
}

type FeedMapProps = {
  points: FeedMapPoint[]
  start: { lat: number; lon: number; name: string }
  selectedId: string | null
  onSelect: (id: string) => void
}

function pinIcon(variant: FeedMapPoint['variant'], active: boolean) {
  const size = active ? 26 : 18
  return L.divIcon({
    className: `map-pin map-pin--${variant} ${active ? 'map-pin--active' : ''}`,
    html: '<span class="map-pin__dot"></span>',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

/** Widok „Mapa” listy propozycji: wydarzenia i miejsca z lokalizacją ze źródła. */
export function FeedMap({ points, start, selectedId, onSelect }: FeedMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const onSelectRef = useRef(onSelect)
  const fitKeyRef = useRef<string | null>(null)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, { center: [54.352, 18.6466], zoom: 12 })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    const resizeObserver = new ResizeObserver(() => map.invalidateSize())
    resizeObserver.observe(containerRef.current)
    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      layerRef.current = null
      fitKeyRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds: L.LatLngExpression[] = [[start.lat, start.lon]]
    L.circleMarker([start.lat, start.lon], {
      radius: 8,
      color: '#15549a',
      weight: 4,
      fillColor: '#ffffff',
      fillOpacity: 1,
    })
      .bindTooltip(`Start: ${start.name}`)
      .addTo(layer)
    for (const point of points) {
      const marker = L.marker([point.lat, point.lon], {
        icon: pinIcon(point.variant, point.id === selectedId),
        title: point.label,
        keyboard: true,
      })
      marker.bindTooltip(point.label)
      marker.on('click', () => onSelectRef.current(point.id))
      marker.addTo(layer)
      bounds.push([point.lat, point.lon])
    }
    // dopasuj widok tylko, gdy zmienił się zestaw punktów — nie przy samym wyborze pinezki
    const fitKey = `${start.lat},${start.lon}|${points.map((point) => point.id).join(',')}`
    if (fitKey === fitKeyRef.current) return
    fitKeyRef.current = fitKey
    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [28, 28], maxZoom: 15, animate: false })
    } else {
      map.setView([start.lat, start.lon], 13, { animate: false })
    }
  }, [points, start.lat, start.lon, start.name, selectedId])

  return <div className="feed-map" ref={containerRef} />
}
