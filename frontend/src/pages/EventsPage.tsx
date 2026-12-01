import { useState } from 'react'
import { Layout } from '../components/Layout'
import { EventIconPreview } from '../components/workspace/EventIconPreview'
import { EventsPanel } from '../components/workspace/EventsPanel'
import { DEMO_EVENTS } from '../data/demoEvents'

export function EventsPage() {
  const [selectedId, setSelectedId] = useState<string | null>(DEMO_EVENTS[0]?.id ?? null)

  return (
    <Layout>
      <main className="feature-page feature-page--events">
        <EventIconPreview />
        <EventsPanel
          events={DEMO_EVENTS}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </main>
    </Layout>
  )
}
