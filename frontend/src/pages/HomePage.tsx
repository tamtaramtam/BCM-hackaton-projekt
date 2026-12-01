import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { loadOnboarding } from '../lib/onboarding'

const QUICK_PROMPTS = [
  ['Co zrobić dziś?', 'Co mogę zrobić dziś po południu w Gdańsku?'],
  ['Co zrobić w weekend?', 'Zaplanuj mi spokojny weekend w Gdańsku.'],
  ['Coś blisko?', 'Co ciekawego mogę zrobić blisko centrum Gdańska?'],
  ['Wstęp wolny?', 'Co dziś można zrobić za darmo w Gdańsku?'],
  ['Coś dla rodziny?', 'Zaproponuj rodzinną aktywność w Gdańsku.'],
  ['Bez barier?', 'Pokaż wydarzenia bez barier i ze łatwym dostępem.'],
  ['Co przy deszczu?', 'Co mogę zrobić w Gdańsku, gdy pada deszcz?'],
] as const

export function HomePage() {
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [draft, setDraft] = useState('')
  const navigate = useNavigate()

  function openAssistant(prompt?: string) {
    navigate('/asystent', { state: { prompt: prompt ?? draft.trim() } })
  }

  return (
    <Layout fillViewport>
      {showOnboarding && (
        <OnboardingFlow onFinished={() => setShowOnboarding(false)} />
      )}
      <main className="home-start">
        <section className="home-start__assistant" aria-labelledby="home-assistant-title">
          <p className="home-start__eyebrow">Asystent Gdańsk na dziś</p>
          <h1 id="home-assistant-title">Co chcesz dziś zrobić?</h1>
          <p className="home-start__lead">
            Opowiedz, ile masz czasu i co lubisz. Asystent ułoży propozycję planu.
          </p>

          <form
            className="home-start__form"
            onSubmit={(event) => {
              event.preventDefault()
              openAssistant()
            }}
          >
            <label
              className="home-start__input-label"
              htmlFor="home-assistant-input"
            >
              Zapytaj o plan na dziś
            </label>
            <div className="home-start__input-row">
              <input
                id="home-assistant-input"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Np. Spędzę popołudnie w Gdańsku..."
              />
              <button
                type="submit"
                className="btn btn--primary home-start__submit"
                disabled={!draft.trim()}
              >
                Zapytaj
              </button>
            </div>
          </form>

          <div className="home-start__examples">
            <p className="home-start__examples-label">Przykładowe pytania</p>
            <div className="home-start__quick" role="group" aria-label="Przykładowe pytania">
              {QUICK_PROMPTS.map(([label, prompt]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => openAssistant(prompt)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="home-start__aside" aria-label="Dodatkowe opcje">
          <button type="button" className="home-shortcut" onClick={() => navigate('/wydarzenia')}>
            <strong>Wszystkie wydarzenia</strong>
            <small>Wyszukaj i przeglądaj propozycje</small>
            <span className="home-shortcut__action">
              Przeglądaj wydarzenia <span aria-hidden="true">→</span>
            </span>
          </button>
          <button type="button" className="home-shortcut" onClick={() => navigate('/mapa')}>
            <strong>Co jest w pobliżu?</strong>
            <small>Sprawdź miejsce i zasięg</small>
            <span className="home-shortcut__action">
              Otwórz mapę <span aria-hidden="true">→</span>
            </span>
          </button>
        </aside>
      </main>
    </Layout>
  )
}
