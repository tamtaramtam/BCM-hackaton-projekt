import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Layout } from '../components/Layout'
import {
  clearLabRuns,
  fetchLabRuns,
  fetchLabScrapers,
  runLabScraper,
  type ScraperInfo,
  type ScraperRunResult,
} from '../api'

export function ScraperLabPage() {
  const [scrapers, setScrapers] = useState<ScraperInfo[]>([])
  const [selectedId, setSelectedId] = useState('demo_fixture')
  const [url, setUrl] = useState('https://example.com')
  const [extraParams, setExtraParams] = useState('{}')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [latest, setLatest] = useState<ScraperRunResult | null>(null)
  const [history, setHistory] = useState<ScraperRunResult[]>([])

  const selected = useMemo(
    () => scrapers.find((item) => item.id === selectedId) ?? null,
    [scrapers, selectedId],
  )

  async function refreshHistory() {
    const data = await fetchLabRuns()
    setHistory(data.runs)
  }

  useEffect(() => {
    let cancelled = false

    async function boot() {
      try {
        const data = await fetchLabScrapers()
        if (cancelled) return
        setScrapers(data.scrapers)
        if (data.scrapers.length > 0) {
          setSelectedId((current) =>
            data.scrapers.some((item) => item.id === current)
              ? current
              : data.scrapers[0].id,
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
      if (selectedId === 'http_preview') {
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

  return (
    <Layout>
      <main className="page lab-page">
        <header className="header">
          <p className="eyebrow">Strefa testowa ekipy</p>
          <h1>Scraper Lab</h1>
          <p className="subtitle">
            Odpalajcie scrapery i oglądajcie wynik. To nie jest widok dla użytkownika końcowego.
          </p>
          <p className="nav-links">
            <Link to="/">← Wróć do aplikacji</Link>
          </p>
        </header>

        <section className="home-panel lab-controls">
          <h2>Uruchom scraper</h2>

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

          {selectedId === 'http_preview' && (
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
      </main>
    </Layout>
  )
}
