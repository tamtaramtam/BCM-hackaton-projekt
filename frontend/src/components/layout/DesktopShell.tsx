import { useState } from 'react'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { AssistantDrawer } from '../assistant/AssistantDrawer'
import { ContextBar } from '../context/ContextBar'
import { ProposalsFeed } from '../feed/ProposalsFeed'
import { PlanPanel } from '../plan/PlanPanel'

/** Komputer: plan jako pasek u góry, propozycje pod nim. Pasek chowa się do góry. */
export function DesktopShell() {
  const { plan } = useDayPlanner()
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [planCollapsed, setPlanCollapsed] = useState(false)
  const stopsCount = plan.stops.length

  return (
    <>
      <ContextBar />
      <main className={`home home--desktop ${planCollapsed ? 'is-plan-collapsed' : ''}`}>
        <aside className={`home__plan ${planCollapsed ? 'is-collapsed' : ''}`}>
          <div className="home__plan-slide" inert={planCollapsed} aria-hidden={planCollapsed}>
            <PlanPanel
              onOpenAssistant={() => setAssistantOpen(true)}
              onCollapse={() => setPlanCollapsed(true)}
            />
          </div>
          <button
            type="button"
            className="plan-band__handle"
            onClick={() => setPlanCollapsed(false)}
            title={
              stopsCount > 0 ? `Pokaż panel Twój plan (${stopsCount})` : 'Pokaż panel Twój plan'
            }
            aria-label="Pokaż panel Twój plan"
            aria-expanded={false}
            aria-hidden={!planCollapsed}
            tabIndex={planCollapsed ? 0 : -1}
          >
            <span>Twój plan</span>
            {stopsCount > 0 && (
              <span className="plan-rail__count" aria-label={`Liczba punktów w planie: ${stopsCount}`}>
                {stopsCount}
              </span>
            )}
            <svg
              className="plan-band__arrow"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </aside>
        <div className="home__feed">
          <ProposalsFeed />
        </div>
      </main>
      <AssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </>
  )
}
