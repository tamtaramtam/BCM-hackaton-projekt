import { useMemo, useState } from 'react'
import { buildGoogleMapsDirectionsUrl } from '../../lib/googleMapsDirections'
import { tr } from '../../i18n/runtime'
import { useLanguage } from '../../context/language'
import { dateLong, formatZl, noun } from '../../lib/text'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import { asReservationInfo } from '../../types/reservation'
import { Orb } from '../agent/Orb'
import {
  PlanReservationReminder,
  type PlanReservationAlertItem,
} from '../reservation/ReservationBox'
import { Sheet } from '../ui/Sheet'
import { PlanRouteMap } from './PlanRouteMap'
import { PlanTimeline } from './PlanTimeline'

function summaryParts(totals: NonNullable<ReturnType<typeof useDayPlanner>['plan']['totals']>): string[] {
  const parts = [noun(totals.events, 'point')]
  parts.push(totals.travel_min > 0 ? tr('travel', { min: totals.travel_min }) : tr('noTravel'))
  if (totals.transfers > 0) parts.push(noun(totals.transfers, 'transfer'))
  if (totals.known_cost > 0) parts.push(`${tr('price')} ${formatZl(totals.known_cost)}`)
  else if (totals.unknown_cost_items === 0) parts.push(tr('free'))
  if (totals.unknown_cost_items > 0) parts.push(tr('somePricesMissing'))
  return parts
}

/** Panel „Twój plan”: podsumowanie, zmiany jednym kliknięciem, linia tramwajowa i mapa trasy. */
/** Rodzaj rady — ten sam wygląd dla wszystkich, ikonka i etykieta mówią, czego dotyczy. */
function tipKind(text: string): { id: string; icon: string; label: string } {
  const folded = text.toLowerCase()
  if (/spóźn|godzin|czynne|kończy|czas|time|open|hour|час|годин|відчин/.test(folded)) {
    return { id: 'time', icon: '⏱', label: tr('tipTime') }
  }
  if (/cen|zł|płatn|bezpłat|ulg|price|cost|цін/.test(folded)) return { id: 'price', icon: 'zł', label: tr('tipPrice') }
  if (/deszcz|śnieg|opad|pogod|prognoz|rain|weather|дощ|погод/.test(folded)) {
    return { id: 'weather', icon: '☂', label: tr('tipWeather') }
  }
  if (/wózk|barier|dostępn|schod|pieszo|stair|access|wheel|сход|візок|бар/.test(folded)) {
    return { id: 'access', icon: '♿', label: tr('tipAccess') }
  }
  if (/nie zmieści|did not fit|не вміст/.test(folded)) return { id: 'dropped', icon: '!', label: tr('tipPlan') }
  return { id: 'info', icon: 'i', label: tr('tipInfo') }
}

export function PlanPanel({
  inSheet = false,
  onOpenAssistant,
  onCollapse,
}: {
  inSheet?: boolean
  onOpenAssistant?: () => void
  onCollapse?: () => void
}) {
  const { plan, freeTime, actions } = useDayPlanner()
  const { t } = useLanguage()
  const [routeOpen, setRouteOpen] = useState(false)
  const busy = plan.status === 'loading'
  const hasStops = plan.stops.length > 0

  const googleMapsUrl = useMemo(
    () =>
      buildGoogleMapsDirectionsUrl({
        start: freeTime.start,
        stops: plan.stops,
        items: plan.items,
        travelMode: 'transit',
      }),
    [freeTime.start, plan.stops, plan.items],
  )

  const reservationAlerts = useMemo<PlanReservationAlertItem[]>(() => {
    const rows: PlanReservationAlertItem[] = []
    for (const item of plan.items) {
      if (item.kind === 'event' && item.event.reservation) {
        rows.push({
          key: `event:${item.event.id}`,
          title: item.event.title,
          reservation: item.event.reservation,
        })
      } else if (item.kind === 'attraction') {
        const res = asReservationInfo(item.attraction.reservation)
        if (res) {
          rows.push({
            key: `attraction:${item.attraction.id}`,
            title: item.attraction.name,
            reservation: res,
          })
        }
      }
    }
    return rows
  }, [plan.items])

  return (
    <section
      className={`plan ${inSheet ? 'plan--sheet' : 'plan--band'} ${busy ? 'is-busy' : ''}`}
      aria-labelledby={inSheet ? undefined : 'plan-title'}
      aria-label={inSheet ? t('yourPlan') : undefined}
      aria-busy={busy}
      data-tour={inSheet ? undefined : 'plan'}
    >
      <header className="plan__head">
        <div className="plan__identity">
          {!inSheet && <h2 id="plan-title">{t('yourPlan')}</h2>}
          <p className="plan__when">
            {dateLong(freeTime.date)}, {freeTime.timeFrom}–{freeTime.timeTo}, start: {freeTime.start.name}
          </p>
        </div>
        <div className="plan__toolbar">
          {hasStops && (
            <>
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() => setRouteOpen(true)}
              >
                Zobacz podgląd trasy
              </button>
              {googleMapsUrl && (
                <a className="btn btn--ghost btn--compact" href={googleMapsUrl} target="_blank" rel="noreferrer">
                  Trasa w Google Maps
                </a>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                disabled={!onOpenAssistant}
                onClick={onOpenAssistant}
              >
                {t('buildMyPlan')}
              </button>
              <button type="button" className="link-button" disabled={busy} onClick={actions.clear}>
                Wyczyść plan
              </button>
            </>
          )}
        </div>
        <div className="plan__head-actions">
          {plan.undo && !busy && (
            <button type="button" className="link-button plan__undo" onClick={actions.undo}>
              Cofnij
            </button>
          )}
          {onOpenAssistant && (
            <button
              type="button"
              className="plan__assistant"
              onClick={onOpenAssistant}
              data-tour="assistant"
            >
              <span className="plan__assistant-orb">
                <Orb agentState={null} colors={['#c8102e', '#d4a017']} />
              </span>
              {t('assistant')}
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              className="plan__collapse"
              onClick={onCollapse}
              title={t('hidePlan')}
              aria-label={t('hidePlan')}
              aria-expanded={true}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 14l6-6 6 6" />
              </svg>
            </button>
          )}
        </div>
      </header>

      <p className="sr-only" aria-live="polite">
        {busy ? t('arranging') : plan.lastChange ?? ''}
      </p>

      {plan.error && <p className="notice notice--error">{plan.error}</p>}
      {plan.dropped.length > 0 && (
        <p className="notice notice--warn">
          {t('dropped', { titles: plan.dropped.map((title) => `„${title}”`).join(', ') })}
        </p>
      )}

      <div className="plan__band">
        <div className="plan__main">
          {!hasStops ? (
            <div className="plan__empty">
              <p className="plan__empty-title">{t('planEmptyTitle')}</p>
              <p>{t('planEmptyLead')}</p>
              <button
                type="button"
                className="btn btn--primary plan__cta"
                onClick={onOpenAssistant}
                disabled={!onOpenAssistant}
              >
                {t('buildMyPlan')}
              </button>
            </div>
          ) : (
            <>
              {plan.totals && (
                <p className="plan__totals">
                  {summaryParts(plan.totals).join(', ')}
                  {busy && <span className="plan__busy">{t('recalculating')}</span>}
                </p>
              )}
              <PlanReservationReminder items={reservationAlerts} />
              <PlanTimeline />
              {plan.warnings.length > 0 && (
                <details className="plan__warnings">
                  <summary>{t('worthKnowing', { count: plan.warnings.length })}</summary>
                  <ul className="tips">
                    {plan.warnings.map((warning) => {
                      const kind = tipKind(warning)
                      return (
                        <li key={warning} className={`tip tip--${kind.id}`}>
                          <span className="tip__icon" aria-hidden="true">
                            {kind.icon}
                          </span>
                          <span className="tip__body">
                            <span className="tip__label">{kind.label}</span>
                            <span className="tip__text">{warning}</span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </details>
              )}
              {plan.summary && (
                <details className="plan__text">
                  <summary>{t('planInSentences')}</summary>
                  <p>{plan.summary}</p>
                </details>
              )}
            </>
          )}
        </div>

      </div>

      <Sheet
        open={routeOpen}
        onClose={() => setRouteOpen(false)}
        title={t('routePreview')}
        variant="bottom"
        className="plan-route-sheet"
      >
        <div className="plan__map plan__map--dialog">
          <PlanRouteMap items={plan.items} start={freeTime.start} />
        </div>
      </Sheet>
    </section>
  )
}
