import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Layout } from '../components/Layout'
import {
  buildAttractions,
  clearLabRuns,
  fetchAttractionKinds,
  fetchAttractions,
  fetchEvents,
  fetchLabRuns,
  fetchLabScrapers,
  runLabScraper,
  toLocalIsoDate,
  type Attraction,
  type AttractionKind,
  type EventsListResponse,
  type ScraperInfo,
  type ScraperRunResult,
} from '../api'

const EVENT_SOURCES = [
  { id: 'gbt', label: 'Gdańsk Bay Tech', sourceName: 'Gdańsk Bay Tech' },
  { id: 'gak', label: 'GAK', sourceName: 'Gdański Archipelag Kultury' },
  { id: 'nck', label: 'NCK', sourceName: 'Nadbałtyckie Centrum Kultury' },
  { id: 'trojmiasto', label: 'Trójmiasto.pl', sourceName: 'Trójmiasto.pl' },
] as const

const URL_SCRAPERS = new Set(['http_preview', 'link_preview'])

export function ScraperLabPage() {
  const [scrapers, setScrapers] = useState<ScraperInfo[]>([])
  const [selectedId, setSelectedId] = useState('link_preview')
  const [url, setUrl] = useState('https://www.trojmiasto.pl/imprezy/')
  const [extraParams, setExtraParams] = useState('{"limit": 8}')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [latest, setLatest] = useState<ScraperRunResult | null>(null)
  const [history, setHistory] = useState<ScraperRunResult[]>([])

  const [kinds, setKinds] = useState<AttractionKind[]>([])
  const [kindFilter, setKindFilter] = useState<string>('muzeum')
  const [attractions, setAttractions] = useState<Attraction[]>([])
  const [attractionsMeta, setAttractionsMeta] = useState<string | null>(null)
  const [attractionsLoading, setAttractionsLoading] = useState(false)
  const [attractionsBuilding, setAttractionsBuilding] = useState(false)
  const [attractionsError, setAttractionsError] = useState<string | null>(null)
  const [autoBuildOnMissing, setAutoBuildOnMissing] = useState(true)

  const [eventsSource, setEventsSource] = useState<(typeof EVENT_SOURCES)[number]['sourceName']>(
    EVENT_SOURCES[0].sourceName,
  )
  const [eventsPayload, setEventsPayload] = useState<EventsListResponse | null>(null)
  const [eventsLoading, setEventsLoading] = useState(false)
  const [eventsError, setEventsError] = useState<string | null>(null)

  const selected = useMemo(
    () => scrapers.find((item) => item.id === selectedId) ?? null,
    [scrapers, selectedId],
  )

  const needsUrl = URL_SCRAPERS.has(selectedId)

  async function refreshHistory() {
    const data = await fetchLabRuns()
    setHistory(data.runs)
  }

  useEffect(() => {
    let cancelled = false

    async function boot() {
      try {
        const [lab, kindsData] = await Promise.all([
          fetchLabScrapers(),
          fetchAttractionKinds().catch(() => ({ kinds: [] as AttractionKind[] })),
        ])
        if (cancelled) return
        setScrapers(lab.scrapers)
        setKinds(kindsData.kinds)
        if (lab.scrapers.length > 0) {
          setSelectedId((current) =>
            lab.scrapers.some((item) => item.id === current)
              ? current
              : lab.scrapers[0].id,
          )
        }
        await refreshHistory()
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Nie udało się załadować labu')
        }
      }
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [])

  async function onRun() {
    setRunning(true)
    setError(null)
    try {
      let params: Record<string, unknown> = {}
      if (extraParams.trim()) {
        params = JSON.parse(extraParams) as Record<string, unknown>
      }
      if (needsUrl) {
        params = { ...params, url }
      }

      const result = await runLabScraper(selectedId, params)
      setLatest(result)
      await refreshHistory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd uruchomienia scrapera')
    } finally {
      setRunning(false)
    }
  }

  async function onClear() {
    await clearLabRuns()
    setHistory([])
    setLatest(null)
  }

  async function runAttractionsBuild(offline = false) {
    setAttractionsBuilding(true)
    setAttractionsError(null)
    setAttractionsMeta(
      offline
        ? 'Przebudowuję z lokalnego raw…'
        : 'Pobieram OpenStreetMap (Overpass) — zwykle 1–5 min…',
    )
    try {
      const built = await buildAttractions(offline)
      setAttractionsMeta(`Zbudowano ${built.count} miejsc → ${built.path}`)
      return built
    } catch (err) {
      setAttractionsError(err instanceof Error ? err.message : 'Build atrakcji nieudany')
      return null
    } finally {
      setAttractionsBuilding(false)
    }
  }

  async function loadAttractions(options?: { allowAutoBuild?: boolean }) {
    const allowAutoBuild = options?.allowAutoBuild ?? autoBuildOnMissing
    setAttractionsLoading(true)
    setAttractionsError(null)
    try {
      const data = await fetchAttractions({
        date: toLocalIsoDate(),
        kind: kindFilter ? [kindFilter] : undefined,
      })
      setAttractions(data.attractions.slice(0, 24))
      setAttractionsMeta(
        `${data.total} miejsc · ${data.date}${data.attribution ? ` · ${data.attribution}` : ''}`,
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Błąd GET /api/attractions'
      const missing = /503|Brak listy miejsc|attractions\.build/i.test(message)
      if (missing && allowAutoBuild) {
        setAttractionsLoading(false)
        const built = await runAttractionsBuild(false)
        if (built) {
          await loadAttractions({ allowAutoBuild: false })
          return
        }
        return
      }
      setAttractions([])
      setAttractionsMeta(null)
      setAttractionsError(
        missing
          ? `${message} — kliknij „Zbuduj dane OSM” (1–5 min) albo odhacz auto-build.`
          : message,
      )
    } finally {
      setAttractionsLoading(false)
    }
  }

  async function loadEventsFromSource() {
    setEventsLoading(true)
    setEventsError(null)
    try {
      const today = toLocalIsoDate()
      const data = await fetchEvents({
        date: today,
        date_to: today,
        city: 'Gdańsk',
        source: [eventsSource],
        limit: 24,
        sort: 'date_asc',
      })
      setEventsPayload(data)
    } catch (err) {
      setEventsPayload(null)
      setEventsError(err instanceof Error ? err.message : 'Błąd GET /api/events')
    } finally {
      setEventsLoading(false)
    }
  }

  return (
    <Layout>
      <main className="page lab-page">
        <header className="header">
          <p className="eyebrow">Strefa testowa ekipy</p>
          <h1>Scraper Lab</h1>
          <p className="subtitle">
            Odpalaj scrapery (w tym nowe: link preview) i oglądaj dane z bazy / OSM.
          </p>
          <p className="nav-links">
            <Link to="/plan">← Wróć do aplikacji</Link>
          </p>
        </header>

        <section className="home-panel lab-controls">
          <h2>Uruchom scraper</h2>

          <div className="ws-filter-row" role="group" aria-label="Szybki wybór źródła">
            {EVENT_SOURCES.map((source) => (
              <button
                key={source.id}
                type="button"
                className={`ws-chip ${selectedId === source.id ? 'is-active' : ''}`}
                onClick={() => setSelectedId(source.id)}
              >
                {source.label}
              </button>
            ))}
            <button
              type="button"
              className={`ws-chip ${selectedId === 'link_preview' ? 'is-active' : ''}`}
              onClick={() => setSelectedId('link_preview')}
            >
              Link preview
            </button>
            <button
              type="button"
              className={`ws-chip ${selectedId === 'http_preview' ? 'is-active' : ''}`}
              onClick={() => setSelectedId('http_preview')}
            >
              HTTP preview
            </button>
          </div>

          <label className="field">
            <span>Scraper</span>
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
              {scrapers.map((scraper) => (
                <option key={scraper.id} value={scraper.id}>
                  {scraper.name}
                </option>
              ))}
            </select>
          </label>

          {selected && <p className="hint">{selected.description}</p>}

          {needsUrl && (
            <label className="field">
              <span>URL</span>
              <input value={url} onChange={(event) => setUrl(event.target.value)} />
            </label>
          )}

          <label className="field">
            <span>Dodatkowe params (JSON)</span>
            <textarea
              rows={3}
              value={extraParams}
              onChange={(event) => setExtraParams(event.target.value)}
            />
          </label>

          <div className="actions">
            <button type="button" className="btn btn--primary" onClick={() => void onRun()} disabled={running}>
              {running ? 'Scrapuję…' : 'Uruchom'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => void onClear()}>
              Wyczyść historię
            </button>
          </div>

          {error && <p className="form-error">{error}</p>}
        </section>

        {latest && (
          <section className="home-panel lab-result">
            <h2>
              Ostatni wynik: {latest.scraper_name}{' '}
              <span className={latest.ok ? 'ok' : 'bad'}>{latest.ok ? 'OK' : 'BŁĄD'}</span>
            </h2>
            <p className="hint">
              {latest.item_count} item(ów)
              {latest.error ? ` · ${latest.error}` : ''}
            </p>

            {latest.logs.length > 0 && (
              <div className="block">
                <h3>Logi</h3>
                <ul>
                  {latest.logs.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="block">
              <h3>Itemy</h3>
              {latest.items.length === 0 && <p>Brak itemów.</p>}
              <div className="cards">
                {latest.items.map((item, index) => (
                  <article key={`${item.title}-${index}`} className="item-card">
                    <h4>{item.title ?? `(bez tytułu #${index + 1})`}</h4>
                    {item.source_url && (
                      <p>
                        <a href={item.source_url} target="_blank" rel="noreferrer">
                          {item.source_url}
                        </a>
                      </p>
                    )}
                    {item.raw_excerpt && <p className="excerpt">{item.raw_excerpt}</p>}
                    <pre>{JSON.stringify(item.data, null, 2)}</pre>
                  </article>
                ))}
              </div>
            </div>

            <details className="block">
              <summary>Pełny JSON wyniku</summary>
              <pre>{JSON.stringify(latest, null, 2)}</pre>
            </details>
          </section>
        )}

        <section className="home-panel">
          <h2>Historia runów (pamięć API)</h2>
          {history.length === 0 && <p className="hint">Brak uruchomień.</p>}
          <ul className="history">
            {history.map((run, index) => (
              <li key={`${run.scraper_id}-${run.started_at}-${index}`}>
                <button type="button" className="history-btn" onClick={() => setLatest(run)}>
                  <strong>{run.scraper_name}</strong> · {run.item_count} itemów ·{' '}
                  {run.ok ? 'OK' : 'błąd'} · {new Date(run.started_at).toLocaleString('pl-PL')}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-panel lab-events-api">
          <h2>Eventy z bazy wg źródła</h2>
          <p className="hint">GET /api/events — dane już zapisane scrapami (dziś, Gdańsk).</p>
          <div className="ws-filter-row" role="group" aria-label="Źródło eventów">
            {EVENT_SOURCES.map((source) => (
              <button
                key={source.sourceName}
                type="button"
                className={`ws-chip ${eventsSource === source.sourceName ? 'is-active' : ''}`}
                onClick={() => setEventsSource(source.sourceName)}
              >
                {source.label}
              </button>
            ))}
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void loadEventsFromSource()}
              disabled={eventsLoading}
            >
              {eventsLoading ? 'Pobieram…' : 'Pobierz z bazy'}
            </button>
          </div>
          {eventsError && <p className="form-error">{eventsError}</p>}
          {eventsPayload && (
            <>
              <p className="hint">
                {eventsPayload.date} · total {eventsPayload.total} · pokazano {eventsPayload.count}
              </p>
              <div className="cards">
                {eventsPayload.events.map((event) => (
                  <article key={String(event.id)} className="item-card">
                    <h4>{event.title}</h4>
                    <p className="excerpt">
                      {(event as { date_label?: string }).date_label ??
                        event.start_date ??
                        'brak daty'}
                      {event.start_time ? ` · ${String(event.start_time).slice(0, 5)}` : ''} ·{' '}
                      {event.source_name}
                    </p>
                    {event.source_url && (
                      <p>
                        <a href={String(event.source_url)} target="_blank" rel="noreferrer">
                          źródło
                        </a>
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="home-panel">
          <h2>Atrakcje OSM (nowe źródło)</h2>
          <p className="hint">
            Najpierw powstaje lokalny plik <code>backend/attractions_data/attractions_gdansk.json</code>{' '}
            (Overpass). Potem <code>GET /api/attractions</code> tylko czyta ten plik — bez sieci.
          </p>
          <label className="field">
            <span>Kategoria</span>
            <select value={kindFilter} onChange={(event) => setKindFilter(event.target.value)}>
              {kinds.map((kind) => (
                <option key={kind.id} value={kind.id}>
                  {kind.label}
                </option>
              ))}
            </select>
          </label>
          <label className="ws-check">
            <input
              type="checkbox"
              checked={autoBuildOnMissing}
              onChange={(event) => setAutoBuildOnMissing(event.target.checked)}
            />
            Przy 503 automatycznie odpal build OSM
          </label>
          <div className="actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void loadAttractions()}
              disabled={attractionsLoading || attractionsBuilding}
            >
              {attractionsBuilding
                ? 'Buduję OSM…'
                : attractionsLoading
                  ? 'Pobieram…'
                  : 'Pobierz atrakcje'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => void runAttractionsBuild(false)}
              disabled={attractionsBuilding || attractionsLoading}
            >
              Zbuduj dane OSM
            </button>
          </div>
          {attractionsError && <p className="form-error">{attractionsError}</p>}
          {attractionsMeta && <p className="hint">{attractionsMeta}</p>}
          <div className="cards">
            {attractions.map((place) => (
              <article key={place.id} className="item-card">
                <h4>{place.name}</h4>
                <p className="excerpt">
                  {place.kind_label}
                  {place.address ? ` · ${place.address}` : ''}
                  {place.is_free === true ? ' · wstęp wolny' : ''}
                  {place.date_label ? ` · ${place.date_label}` : ''}
                </p>
                {place.website && (
                  <p>
                    <a href={place.website} target="_blank" rel="noreferrer">
                      strona
                    </a>
                  </p>
                )}
                <p>
                  <a href={place.source_url} target="_blank" rel="noreferrer">
                    OSM
                  </a>
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </Layout>
  )
}
