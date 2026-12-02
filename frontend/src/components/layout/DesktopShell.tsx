import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../context/language'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { useAgentSurface } from '../assistant/agentSurface'
import { ContextBar } from '../context/ContextBar'
import { ProposalsFeed } from '../feed/ProposalsFeed'
import { PlanPanel } from '../plan/PlanPanel'

/** Komputer: plan jako pasek u góry, propozycje pod nim. Pasek chowa się do góry. */
export function DesktopShell() {
  const { plan } = useDayPlanner()
  const { t } = useLanguage()
  const { openDesk } = useAgentSurface()
  const [planCollapsed, setPlanCollapsed] = useState(false)
  const planRef = useRef<HTMLElement>(null)
  const stopsCount = plan.stops.length

  // Gdy panel planu dobije do góry/dołu, dalsze kółko ma przewijać stronę —
  // w przeciwną stronę priorytet ma nadal scroll wewnątrz „Twój plan”.
  useEffect(() => {
    const el = planRef.current
    if (!el) return

    const onWheel = (event: WheelEvent) => {
      if (planCollapsed) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return

      const maxScroll = el.scrollHeight - el.clientHeight
      if (maxScroll <= 1) return

      const atTop = el.scrollTop <= 0
      const atBottom = el.scrollTop >= maxScroll - 1
      const goingDown = event.deltaY > 0
      const goingUp = event.deltaY < 0

      if ((goingUp && atTop) || (goingDown && atBottom)) {
        window.scrollBy({ top: event.deltaY, left: 0 })
        event.preventDefault()
      }
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [planCollapsed])

  return (
    <>
      <ContextBar />
      <main className={`home home--desktop ${planCollapsed ? 'is-plan-collapsed' : ''}`}>
        <aside
          ref={planRef}
          className={`home__plan ${planCollapsed ? 'is-collapsed' : ''}`}
        >
          <div className="home__plan-slide" inert={planCollapsed} aria-hidden={planCollapsed}>
            <PlanPanel
              onOpenAssistant={openDesk}
              onCollapse={() => setPlanCollapsed(true)}
            />
          </div>
          <button
            type="button"
            className="plan-band__handle"
            onClick={() => setPlanCollapsed(false)}
            title={stopsCount > 0 ? t('showPlanCount', { count: stopsCount }) : t('showPlan')}
            aria-label={t('showPlan')}
            aria-expanded={false}
            aria-hidden={!planCollapsed}
            tabIndex={planCollapsed ? 0 : -1}
          >
            <span>{t('yourPlan')}</span>
            {stopsCount > 0 && (
              <span className="plan-rail__count" aria-label={t('planCountAria', { count: stopsCount })}>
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
    </>
  )
}
