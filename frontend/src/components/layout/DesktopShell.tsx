import { useState } from 'react'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { AssistantDrawer } from '../assistant/AssistantDrawer'
import { ContextBar } from '../context/ContextBar'
import { ProposalsFeed } from '../feed/ProposalsFeed'
import { PlanPanel } from '../plan/PlanPanel'

/** Komputer: pytanie o wolny czas na górze, propozycje po lewej, wysuwany plan po prawej. */
export function DesktopShell() {
  const { plan } = useDayPlanner()
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [planCollapsed, setPlanCollapsed] = useState(false)
  const stopsCount = plan.stops.length

  return (
    <>
      <ContextBar />
      <main className={`home home--desktop ${planCollapsed ? 'is-plan-collapsed' : ''}`}>
        <div className="home__feed">
          <ProposalsFeed />
        </div>
        <aside className={`home__plan ${planCollapsed ? 'is-collapsed' : ''}`}>
          {planCollapsed ? (
            <button
              type="button"
              className="plan-rail__toggle"
              onClick={() => setPlanCollapsed(false)}
              title={
                stopsCount > 0
                  ? `Wysuń panel Twój plan (${stopsCount})`
                  : 'Wysuń panel Twój plan'
              }
              aria-label="Wysuń panel Twój plan"
              aria-expanded={false}
            >
              <svg
                className="plan-rail__arrow"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M13 6l-6 6 6 6" />
                <path d="M19 6l-6 6 6 6" />
              </svg>
              {stopsCount > 0 && (
                <span className="plan-rail__count" aria-label={`Liczba punktów w planie: ${stopsCount}`}>
                  {stopsCount}
                </span>
              )}
            </button>
          ) : (
            <PlanPanel
              onOpenAssistant={() => setAssistantOpen(true)}
              onCollapse={() => setPlanCollapsed(true)}
            />
          )}
        </aside>
      </main>
      <AssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </>
  )
}
