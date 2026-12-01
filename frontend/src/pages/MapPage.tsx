import { Layout } from '../components/Layout'
import { RangeMap } from '../components/workspace/RangeMap'
import { DEMO_EVENTS } from '../data/demoEvents'

export function MapPage() {
  return (
    <Layout fillViewport>
      <main className="feature-page feature-page--map">
        <div className="map-page__panel">
          <RangeMap events={DEMO_EVENTS} />
        </div>
      </main>
    </Layout>
  )
}
