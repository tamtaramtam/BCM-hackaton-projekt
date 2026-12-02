import { useEffect, useMemo, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { addLightTiles } from '../../lib/mapTiles'
import type { PlanItem } from '../../types/dayPlan'

type PlanRouteMapProps = {
  items: PlanItem[]
  start?: { lat: number; lon: number; name?: string } | null
}

type MarkerPoint = { lat: number; lon: number; label: string; kind: string }

function collectGeometry(items: PlanItem[], start?: PlanRouteMapProps['start']) {
  const polylines: Array<{ points: L.LatLngExpression[]; kind: 'walk' | 'ride' }> = []
  const markers: MarkerPoint[] = []

  if (start) {
    markers.push({ lat: start.lat, lon: start.lon, label: start.name || 'Start', kind: 'start' })
  }

  for (const item of items) {
    if (item.kind === 'travel' && item.legs) {
      for (const leg of item.legs) {
        if (leg.path && leg.path.length >= 2) {
          polylines.push({
            points: leg.path.map(([lat, lon]) => [lat, lon] as L.LatLngExpression),
            kind: leg.type === 'ride' ? 'ride' : 'walk',
          })
        } else if (leg.from?.lat != null && leg.to?.lat != null) {
          polylines.push({
            points: [
              [leg.from.lat, leg.from.lon],
              [leg.to.lat, leg.to.lon],
            ],
            kind: leg.type === 'ride' ? 'ride' : 'walk',
          })
        }
      }
    }

    if (item.kind === 'event') {
      const lat = item.event.location.latitude
      const lon = item.event.location.longitude
      if (lat != null && lon != null) {
        markers.push({ lat, lon, label: item.event.title, kind: 'event' })
      }
    }
    if (item.kind === 'attraction') {
      markers.push({
        lat: item.attraction.latitude,
        lon: item.attraction.longitude,
        label: item.attraction.name,
        kind: 'attraction',
      })
    }
  }

  return { polylines, markers }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

export function PlanRouteMap({ items, start }: PlanRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)

  const geometry = useMemo(() => collectGeometry(items, start), [items, start])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [54.352, 18.6466],
      zoom: 12,
      scrollWheelZoom: false,
      zoomControl: true,
    })

    addLightTiles(map)

    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize()
    })
    resizeObserver.observe(containerRef.current)

    return () => {
      resizeObserver.disconnect()
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return

    layer.clearLayers()
    const bounds: L.LatLngExpression[] = []

    for (const line of geometry.polylines) {
      const color = line.kind === 'ride' ? '#c8102e' : '#122338'
      const poly = L.polyline(line.points, {
        color,
        weight: line.kind === 'ride' ? 5 : 3,
        dashArray: line.kind === 'walk' ? '2 7' : undefined,
        lineCap: 'round',
        opacity: 0.95,
      })
      poly.addTo(layer)
      for (const point of line.points) bounds.push(point)
    }

    let stopNumber = 0
    for (const marker of geometry.markers) {
      const isStart = marker.kind === 'start'
      if (!isStart) stopNumber += 1
      const label = isStart ? 'Start' : marker.label
      const icon = L.divIcon({
        className: `route-pin route-pin--${marker.kind}`,
        html: `<span class="route-pin__dot">${isStart ? '' : stopNumber}</span><span class="route-pin__label">${escapeHtml(label)}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      })
      L.marker([marker.lat, marker.lon], { icon, title: label, keyboard: false }).addTo(layer)
      bounds.push([marker.lat, marker.lon])
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 14, animate: false })
    }
    map.invalidateSize()
  }, [geometry])

  const empty = geometry.markers.length === 0 && geometry.polylines.length === 0

  return (
    <div className="plan-route-map">
      {empty && <p className="plan-route-map__empty">Dodaj punkty, żeby zobaczyć trasę.</p>}
      {!empty && (
        <ul className="plan-route-map__legend" aria-label="Legenda mapy">
          <li><span className="legend-dot legend-dot--event" aria-hidden="true" />Wydarzenie</li>
          <li><span className="legend-dot legend-dot--attraction" aria-hidden="true" />Miejsce</li>
          <li><span className="legend-line legend-line--ride" aria-hidden="true" />Tramwaj / autobus</li>
          <li><span className="legend-line legend-line--walk" aria-hidden="true" />Pieszo</li>
        </ul>
      )}
      <div className="plan-route-map__canvas" ref={containerRef} />
    </div>
  )
}
