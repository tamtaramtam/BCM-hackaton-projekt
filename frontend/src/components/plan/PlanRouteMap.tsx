import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { addLightTiles } from '../../lib/mapTiles'
import type { PlanItem } from '../../types/dayPlan'

type PlanRouteMapProps = {
  items: PlanItem[]
  start?: { lat: number; lon: number; name?: string } | null
}

type MarkerPoint = {
  id: string
  lat: number
  lon: number
  label: string
  kind: 'start' | 'event' | 'attraction'
  index: number | null
  time: string | null
  image: string | null
  blurb: string | null
}

function plainText(value: string | null | undefined, max = 140): string | null {
  if (!value) return null
  const text = value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > max ? `${text.slice(0, max - 1).trim()}…` : text
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

type RouteLineKind = 'walk' | 'ride' | 'bike' | 'car'

function lineKind(type: string | undefined): RouteLineKind {
  if (type === 'ride') return 'ride'
  if (type === 'bike') return 'bike'
  if (type === 'car') return 'car'
  return 'walk'
}

function collectGeometry(items: PlanItem[], start?: PlanRouteMapProps['start']) {
  const polylines: Array<{ points: L.LatLngExpression[]; kind: RouteLineKind }> = []
  const markers: MarkerPoint[] = []
  let index = 0

  if (start) {
    markers.push({
      id: 'start',
      lat: start.lat,
      lon: start.lon,
      label: start.name || 'Start',
      kind: 'start',
      index: null,
      time: null,
      image: null,
      blurb: 'Tu zaczyna się dzień.',
    })
  }

  for (const item of items) {
    if (item.kind === 'travel' && item.legs) {
      for (const leg of item.legs) {
        const kind = lineKind(leg.type)
        if (leg.path && leg.path.length >= 2) {
          polylines.push({
            points: leg.path.map(([lat, lon]) => [lat, lon] as L.LatLngExpression),
            kind,
          })
        } else if (leg.from?.lat != null && leg.to?.lat != null) {
          polylines.push({
            points: [
              [leg.from.lat, leg.from.lon],
              [leg.to.lat, leg.to.lon],
            ],
            kind,
          })
        }
      }
    }

    if (item.kind === 'event') {
      const lat = item.event.location.latitude
      const lon = item.event.location.longitude
      if (lat != null && lon != null) {
        index += 1
        markers.push({
          id: `event:${item.event.id}`,
          lat,
          lon,
          label: item.event.title,
          kind: 'event',
          index,
          time: item.start,
          image: item.event.image_url ?? null,
          blurb: plainText(item.event.description) ?? item.event.location.name ?? item.event.location.address ?? null,
        })
      }
    }
    if (item.kind === 'attraction') {
      index += 1
      const place = [item.attraction.kind_label, item.attraction.address].filter(Boolean).join(', ')
      markers.push({
        id: `attraction:${item.attraction.id}`,
        lat: item.attraction.latitude,
        lon: item.attraction.longitude,
        label: item.attraction.name,
        kind: 'attraction',
        index,
        time: item.start,
        image: null,
        blurb: place || null,
      })
    }
  }

  return { polylines, markers }
}

function stopIcon(marker: MarkerPoint) {
  const numbered = marker.index != null
  return L.divIcon({
    className: numbered ? 'route-pin' : 'route-pin route-pin--start',
    html:
      `<span class="route-pin__dot">${numbered ? marker.index : ''}</span>` +
      `<span class="route-pin__label">${escapeHtml(marker.label)}</span>`,
    iconSize: [210, 32],
    iconAnchor: [16, 16],
  })
}

export function PlanRouteMap({ items, start }: PlanRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const pinMarkers = useRef<Map<string, L.Marker>>(new Map())
  const [selection, setSelection] = useState<string | null | undefined>(undefined)
  const [imageFailed, setImageFailed] = useState(false)

  const geometry = useMemo(() => collectGeometry(items, start), [items, start])
  const selected =
    selection === undefined
      ? (geometry.markers.find((marker) => marker.index != null) ?? null)
      : (geometry.markers.find((marker) => marker.id === selection) ?? null)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      center: [54.352, 18.6466],
      zoom: 12,
      scrollWheelZoom: false,
      zoomControl: false,
    })
    L.control.zoom({ position: 'topright' }).addTo(map)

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
    pinMarkers.current.clear()
    const bounds: L.LatLngExpression[] = []

    for (const line of geometry.polylines) {
      const style =
        line.kind === 'ride'
          ? { color: '#c8102e', weight: 4, dashArray: undefined as string | undefined }
          : line.kind === 'bike'
            ? { color: '#0b6e4f', weight: 3, dashArray: '8 6' }
            : line.kind === 'car'
              ? { color: '#1f4e79', weight: 4, dashArray: undefined as string | undefined }
              : { color: '#122338', weight: 3, dashArray: '6 8' }
      const poly = L.polyline(line.points, {
        color: style.color,
        weight: style.weight,
        dashArray: style.dashArray,
        opacity: 0.9,
      })
      poly.addTo(layer)
      for (const point of line.points) bounds.push(point)
    }

    for (const marker of geometry.markers) {
      const pin = L.marker([marker.lat, marker.lon], {
        icon: stopIcon(marker),
        keyboard: true,
        title: marker.label,
        zIndexOffset: marker.index == null ? 0 : 100,
      })
      pin.on('click', () => {
        setImageFailed(false)
        setSelection(marker.id)
      })
      pin.addTo(layer)
      pinMarkers.current.set(marker.id, pin)
      bounds.push([marker.lat, marker.lon])
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [24, 24], maxZoom: 14, animate: false })
    }
    map.invalidateSize()
  }, [geometry])

  useEffect(() => {
    for (const [id, pin] of pinMarkers.current) {
      const active = id === selected?.id
      pin.setZIndexOffset(active ? 100000 : 100)
      pin.getElement()?.classList.toggle('is-selected', active)
    }
  }, [geometry, selected])

  const empty = geometry.markers.length === 0 && geometry.polylines.length === 0
  const showImage = Boolean(selected?.image) && !imageFailed

  return (
    <div className="plan-route-map">
      {empty && <p className="plan-route-map__empty">Dodaj punkty, żeby zobaczyć trasę.</p>}
      <div className="plan-route-map__legend" aria-hidden="true">
        <span><i className="route-pin__swatch" /> Punkt na trasie</span>
        <span><i className="route-pin__swatch route-pin__swatch--selected" /> Wybrany punkt</span>
        <span><i className="route-pin__swatch route-pin__swatch--walk" /> Pieszo</span>
        <span><i className="route-pin__swatch route-pin__swatch--bike" /> Rower</span>
        <span><i className="route-pin__swatch route-pin__swatch--car" /> Samochód</span>
        <span><i className="route-pin__swatch route-pin__swatch--ride" /> Komunikacja</span>
      </div>
      {selected && (
        <article className="route-card">
          {showImage && (
            <img
              src={selected.image ?? undefined}
              alt=""
              onError={() => setImageFailed(true)}
            />
          )}
          <div className="route-card__body">
            <p className="route-card__kicker">
              {selected.index == null ? 'Start' : `Punkt ${selected.index}`}
              {selected.time ? ` · ${selected.time}` : ''}
            </p>
            <h3>{selected.label}</h3>
            {selected.blurb && <p>{selected.blurb}</p>}
          </div>
          <button
            type="button"
            className="route-card__close"
            onClick={() => setSelection(null)}
            aria-label="Zamknij opis punktu"
          >
            ×
          </button>
        </article>
      )}
      <div className="plan-route-map__canvas" ref={containerRef} />
    </div>
  )
}
