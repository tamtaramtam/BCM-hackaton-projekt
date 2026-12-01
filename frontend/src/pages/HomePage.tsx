import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchHealth, type HealthResponse } from '../api'

export function HomePage() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const data = await fetchHealth()
        if (!cancelled) {
          setHealth(data)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Nie udało się połączyć z API')
          setHealth(null)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <main className="page">
      <header className="header">
        <p className="eyebrow">SmartApp · Gdańsk na dziś</p>
        <h1>Gdańsk na dziś</h1>
        <p className="subtitle">
          Baza projektu — frontend połączony z FastAPI. Treści i funkcje dojdą później.
        </p>
        <p className="nav-links">
          <Link to="/lab">Scraper Lab (testy ekipy)</Link>
        </p>
      </header>

      <section className="status" aria-live="polite">
        <h2>Status połączeń</h2>
        {loading && <p>Sprawdzam API…</p>}
        {error && (
          <p className="error">
            Backend niedostępny ({error}). Uruchom FastAPI na porcie 8000.
          </p>
        )}
        {health && (
          <ul>
            <li>
              API: <strong>{health.status}</strong> ({health.environment})
            </li>
            <li>
              Supabase:{' '}
              <strong>{health.services.supabase.ready ? 'OK' : 'oczekuje na klucz'}</strong>
              <span> — {health.services.supabase.message}</span>
            </li>
            <li>
              Groq:{' '}
              <strong>{health.services.groq.ready ? 'OK' : 'oczekuje na klucz'}</strong>
              <span> — {health.services.groq.message}</span>
            </li>
            <li>
              ElevenLabs:{' '}
              <strong>{health.services.elevenlabs.ready ? 'OK' : 'oczekuje na klucz'}</strong>
              <span> — {health.services.elevenlabs.message}</span>
            </li>
          </ul>
        )}
      </section>
    </main>
  )
}
