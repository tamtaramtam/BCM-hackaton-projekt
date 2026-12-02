import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { supabase } from '../lib/supabase'

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [message, setMessage] = useState('Potwierdzamy konto…')
  const [ok, setOk] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false

    async function finishAuth() {
      if (!supabase) {
        setOk(false)
        setMessage('Brak konfiguracji Supabase.')
        return
      }

      try {
        const url = new URL(window.location.href)
        const code = url.searchParams.get('code')
        const tokenHash = url.searchParams.get('token_hash')
        const type = url.searchParams.get('type')

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) throw error
        } else if (tokenHash && type) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: type as 'email' | 'signup' | 'invite' | 'magiclink' | 'recovery',
          })
          if (error) throw error
        } else {
          // Tokeny w hashu (#access_token=...) — klient zwykle ogarnie sam
          const { data, error } = await supabase.auth.getSession()
          if (error) throw error
          if (!data.session) {
            throw new Error(
              'Brak kodu potwierdzenia w linku. Sprawdź Redirect URLs w Supabase albo potwierdź konto ręcznie w Users.',
            )
          }
        }

        if (cancelled) return
        setOk(true)
        setMessage('Konto potwierdzone. Możesz korzystać z aplikacji.')
        window.setTimeout(() => navigate('/plan', { replace: true }), 1200)
      } catch (err) {
        if (cancelled) return
        setOk(false)
        setMessage(err instanceof Error ? err.message : 'Nie udało się potwierdzić konta.')
      }
    }

    void finishAuth()
    return () => {
      cancelled = true
    }
  }, [navigate])

  return (
    <Layout>
      <main className="page">
        <section className="home-panel">
          <h1>Potwierdzenie konta</h1>
          <p className={ok === false ? 'form-error' : undefined}>{message}</p>
          {ok === false && (
            <p className="hint">
              Najprostszy hackatonowy sposób: Supabase → Authentication → Users → Confirm user.
            </p>
          )}
          <p className="nav-links">
            <Link to="/">Wróć na start</Link>
          </p>
        </section>
      </main>
    </Layout>
  )
}
