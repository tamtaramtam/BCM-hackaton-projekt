import { useState } from 'react'
import { Layout } from '../components/Layout'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { AiChatPanel } from '../components/workspace/AiChatPanel'
import { EventsPanel } from '../components/workspace/EventsPanel'
import { DEMO_EVENTS } from '../data/demoEvents'
import { loadOnboarding } from '../lib/onboarding'

export function HomePage() {
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [selectedId, setSelectedId] = useState<string | null>(DEMO_EVENTS[0]?.id ?? null)
  const [mobileTab, setMobileTab] = useState<'events' | 'chat'>('events')

  return (
    <Layout fillViewport>
      {showOnboarding && (
        <OnboardingFlow onFinished={() => setShowOnboarding(false)} />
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
            Wydarzenia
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
            events={DEMO_EVENTS}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </div>

        <div className={`workspace__col workspace__col--chat is-${mobileTab}`}>
          <AiChatPanel />
        </div>
      </main>
    </Layout>
  )
}
