import { useCallback, useMemo, useState } from 'react'
import { Layout } from '../components/Layout'
import { OnboardingFlow } from '../components/onboarding/OnboardingFlow'
import { AiChatPanel } from '../components/workspace/AiChatPanel'
import { DayPlanPanel } from '../components/workspace/DayPlanPanel'
import { EventsPanel } from '../components/workspace/EventsPanel'
import { rebuildPlanTimeline } from '../lib/rebuildPlanTimeline'
import { loadOnboarding, resetOnboarding } from '../lib/onboarding'
import { toLocalIsoDate } from '../api'
import { DEFAULT_MAP_RANGE, type MapRange } from '../types/mapRange'
import type { PlanItem, PlanStop } from '../types/dayPlan'

export function HomePage() {
  const [showOnboarding, setShowOnboarding] = useState(() => !loadOnboarding().finished)
  const [onboardingKey, setOnboardingKey] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileTab, setMobileTab] = useState<'events' | 'plan' | 'chat'>('events')
  const [mapRange, setMapRange] = useState<MapRange>(DEFAULT_MAP_RANGE)

  const [planDate, setPlanDate] = useState(() => toLocalIsoDate())
  const [planStops, setPlanStops] = useState<PlanStop[]>([])
  const [planItems, setPlanItems] = useState<PlanItem[]>([])
  const [planWarnings, setPlanWarnings] = useState<string[]>([])
  const [planSummary, setPlanSummary] = useState<string | null>(null)
  const [planLoading, setPlanLoading] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const [, setPlanStart] = useState<{ lat: number; lon: number; name: string } | null>(null)

  const planStopKeys = useMemo(
    () => new Set(planStops.map((stop) => stop.key)),
    [planStops],
  )

  function replaySurvey() {
    resetOnboarding()
    setOnboardingKey((key) => key + 1)
    setShowOnboarding(true)
  }

  const applyBuiltPlan = useCallback(
    (payload: {
      items: PlanItem[]
      warnings: string[]
      summary: string | null
      date: string
      start: { lat: number; lon: number; name: string }
    }) => {
      setPlanItems(payload.items)
      setPlanWarnings(payload.warnings)
      setPlanSummary(payload.summary)
      setPlanDate(payload.date)
      setPlanStart(payload.start)
    },
    [],
  )

  const addToPlan = useCallback(
    async (stop: PlanStop) => {
      if (planStopKeys.has(stop.key)) {
        setMobileTab('plan')
        return
      }
      const next = [...planStops, stop]
      setPlanStops(next)
      setMobileTab('plan')
      setPlanLoading(true)
      setPlanError(null)
      try {
        const start = {
          lat: mapRange.lat,
          lon: mapRange.lon,
          name: mapRange.label || 'Start',
        }
        const result = await rebuildPlanTimeline({
          stops: next,
          date: planDate,
          start,
          timeFrom: '10:00',
        })
        applyBuiltPlan({
          items: result.items,
          warnings: result.warnings,
          summary: null,
          date: planDate,
          start,
        })
      } catch (err) {
        setPlanError(err instanceof Error ? err.message : 'Nie udało się dodać do planu')
      } finally {
        setPlanLoading(false)
      }
    },
    [planStopKeys, planStops, mapRange, planDate, applyBuiltPlan],
  )

  function clearPlan() {
    setPlanStops([])
    setPlanItems([])
    setPlanWarnings([])
    setPlanSummary(null)
    setPlanError(null)
    setPlanStart(null)
  }

  return (
    <Layout fillViewport onReplaySurvey={replaySurvey}>
      {showOnboarding && (
        <OnboardingFlow
          key={onboardingKey}
          onFinished={() => setShowOnboarding(false)}
        />
      )}

      <main className="workspace workspace--with-plan">
        <div className="workspace__mobile-tabs" role="tablist" aria-label="Widoki">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'events'}
            className={mobileTab === 'events' ? 'is-active' : ''}
            onClick={() => setMobileTab('events')}
          >
            <span className="tab-icon tab-icon--list" aria-hidden="true" />
            Propozycje
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'plan'}
            className={mobileTab === 'plan' ? 'is-active' : ''}
            onClick={() => setMobileTab('plan')}
          >
            <span className="tab-icon tab-icon--plan" aria-hidden="true" />
            Plan dnia
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'chat'}
            className={mobileTab === 'chat' ? 'is-active' : ''}
            onClick={() => setMobileTab('chat')}
          >
            <span className="tab-icon tab-icon--chat" aria-hidden="true" />
            Asystent
          </button>
        </div>

        <div className={`workspace__col workspace__col--events is-${mobileTab}`}>
          <EventsPanel
            selectedId={selectedId}
            onSelect={setSelectedId}
            mapRange={mapRange}
            planStopKeys={planStopKeys}
            onAddToPlan={(stop) => void addToPlan(stop)}
          />
        </div>

        <div className={`workspace__col workspace__col--plan is-${mobileTab}`}>
          <DayPlanPanel
            mapRange={mapRange}
            date={planDate}
            stops={planStops}
            items={planItems}
            warnings={planWarnings}
            summary={planSummary}
            loading={planLoading}
            error={planError}
            onStopsChange={setPlanStops}
            onPlanBuilt={applyBuiltPlan}
            onClear={clearPlan}
            onLoading={setPlanLoading}
            onError={setPlanError}
          />
        </div>

        <div className={`workspace__col workspace__col--chat is-${mobileTab}`}>
          <AiChatPanel
            mapRange={mapRange}
            onMapRangeChange={setMapRange}
            planDate={planDate}
            onAutoPlan={(payload) => {
              setPlanStops(payload.stops)
              applyBuiltPlan({
                items: payload.items,
                warnings: payload.warnings,
                summary: payload.summary,
                date: payload.date,
                start: payload.start,
              })
              setMobileTab('plan')
            }}
          />
        </div>
      </main>
    </Layout>
  )
}
