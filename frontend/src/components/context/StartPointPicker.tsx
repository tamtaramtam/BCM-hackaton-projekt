import { useEffect, useId, useState } from 'react'
import { fetchPlaces, type PlaceHit } from '../../api'
import { DEFAULT_START } from '../../lib/dayPlanner/planRequest'
import type { StartPoint } from '../../lib/dayPlanner/types'
import { StartMap } from './StartMap'

type StartPointPickerProps = {
  value: StartPoint
  onChange: (next: StartPoint) => void
  onDone?: () => void
}

type GeoState = 'idle' | 'asking' | 'denied' | 'unavailable'

export function StartPointPicker({ value, onChange, onDone }: StartPointPickerProps) {
  const inputId = useId()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceHit[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [geo, setGeo] = useState<GeoState>('idle')

  const trimmed = query.trim()

  useEffect(() => {
    if (trimmed.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setSearching(true)
      setSearchError(null)
      fetchPlaces(trimmed, controller.signal)
        .then((response) => setResults(response.results))
        .catch(() => {
          if (!controller.signal.aborted) {
            setResults([])
            setSearchError('Wyszukiwarka nie odpowiada. Wybierz punkt na mapie albo użyj swojej lokalizacji.')
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed])

  function pick(next: StartPoint) {
    onChange(next)
    setQuery('')
    setResults([])
    onDone?.()
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setGeo('unavailable')
      return
    }
    setGeo('asking')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeo('idle')
        pick({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          name: 'Twoja lokalizacja',
          source: 'geo',
        })
      },
      () => setGeo('denied'),
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }

  const showResults = trimmed.length >= 2

  return (
    <div className="start-picker">
      <p className="start-picker__current">
        Teraz: <strong>{value.name}</strong>
      </p>

      <div className="start-picker__search">
        <label htmlFor={inputId}>Przystanek, ulica albo dzielnica</label>
        <input
          id={inputId}
          type="search"
          autoFocus
          autoComplete="off"
          placeholder="Np. Orunia, Brama Wyżynna, Grunwaldzka 100"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {showResults && (
        <ul className="start-picker__results" aria-live="polite">
          {searching && results.length === 0 && <li className="start-picker__note">Szukam…</li>}
          {!searching && !searchError && results.length === 0 && (
            <li className="start-picker__note">Nic nie znaleziono. Spróbuj innej nazwy.</li>
          )}
          {searchError && <li className="start-picker__note">{searchError}</li>}
          {results.map((hit) => (
            <li key={`${hit.kind}-${hit.name}-${hit.lat}`}>
              <button
                type="button"
                className="start-picker__hit"
                onClick={() => pick({ lat: hit.lat, lon: hit.lon, name: hit.name, source: 'search' })}
              >
                <span className={`start-picker__kind start-picker__kind--${hit.kind}`}>
                  {hit.kind === 'stop' ? 'Przystanek' : 'Miejsce'}
                </span>
                <span className="start-picker__name">{hit.name}</span>
                {hit.description && hit.kind !== 'stop' && (
                  <span className="start-picker__desc">{hit.description}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="start-picker__actions">
        <button
          type="button"
          className="btn btn--ghost btn--compact"
          onClick={useMyLocation}
          disabled={geo === 'asking'}
        >
          {geo === 'asking' ? 'Ustalam położenie…' : 'Użyj mojej lokalizacji'}
        </button>
        {value.source !== 'default' && (
          <button type="button" className="link-button" onClick={() => pick({ ...DEFAULT_START })}>
            Wróć do centrum Gdańska
          </button>
        )}
      </div>
      {geo === 'denied' && (
        <p className="start-picker__note">
          Przeglądarka nie udostępniła lokalizacji. Wpisz miejsce albo kliknij na mapie.
        </p>
      )}
      {geo === 'unavailable' && (
        <p className="start-picker__note">Ta przeglądarka nie obsługuje lokalizacji.</p>
      )}

      <p className="start-picker__map-hint">Możesz też kliknąć na mapie.</p>
      <StartMap
        lat={value.lat}
        lon={value.lon}
        onPick={(point) => onChange({ ...point, name: 'Punkt na mapie', source: 'map' })}
      />
    </div>
  )
}
