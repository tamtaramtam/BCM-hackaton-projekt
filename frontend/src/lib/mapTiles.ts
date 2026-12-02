import L from 'leaflet'

/**
 * Podkład OpenStreetMap (bez klucza API). Spokojny, jasny wygląd daje filtr CSS
 * na warstwie kafelków (styles/maps.css) — trasa i punkty planu są na nim czytelniejsze.
 */
export function addLightTiles(map: L.Map): L.TileLayer {
  map.getContainer().classList.add('map--soft')
  return L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19,
  }).addTo(map)
}
