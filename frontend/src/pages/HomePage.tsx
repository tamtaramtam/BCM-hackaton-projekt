import { useState } from 'react'
import { Layout } from '../components/Layout'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { AiChatPanel } from '../components/workspace/AiChatPanel'
import { EventsPanel } from '../components/workspace/EventsPanel'
import { loadOnboarding, resetOnboarding } from '../lib/onboarding'
import { DEFAULT_MAP_RANGE, type MapRange } from '../types/mapRange'

export function HomePage() {
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [onboardingKey, setOnboardingKey] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileTab, setMobileTab] = useState<'events' | 'chat'>('events')
  const [mapRange, setMapRange] = useState<MapRange>(DEFAULT_MAP_RANGE)

  function replaySurvey() {
    resetOnboarding()
    setOnboardingKey((key) => key + 1)
    setShowOnboarding(true)
  }

  return (
    <Layout fillViewport onReplaySurvey={replaySurvey}>
      {showOnboarding && (
        <OnboardingFlow
          key={onboardingKey}
          onFinished={() => setShowOnboarding(false)}
        />
      )}

      <main className="workspace workspace--no-map">
        <div className="workspace__mobile-tabs" role="tablist" aria-label="Widoki">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'events'}
            className={mobileTab === 'events' ? 'is-active' : ''}
            onClick={() => setMobileTab('events')}
          >
            Wydarzenia i atrakcje
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'chat'}
            className={mobileTab === 'chat' ? 'is-active' : ''}
            onClick={() => setMobileTab('chat')}
          >
            Czat
          </button>
        </div>

        <div className={`workspace__col workspace__col--events is-${mobileTab}`}>
          <EventsPanel
            selectedId={selectedId}
            onSelect={setSelectedId}
            mapRange={mapRange}
          />
        </div>

        <div className={`workspace__col workspace__col--chat is-${mobileTab}`}>
          <AiChatPanel mapRange={mapRange} onMapRangeChange={setMapRange} />
        </div>
      </main>
    </Layout>
  )
}
