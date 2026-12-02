import { useMemo, useState } from 'react'
import { buildGoogleMapsDirectionsUrl } from '../../lib/googleMapsDirections'
import { countLabel, dateLong, formatZl } from '../../lib/text'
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
  const parts = [countLabel(totals.events, 'punkt', 'punkty', 'punktów')]
  parts.push(totals.travel_min > 0 ? `dojazdy ${totals.travel_min} min` : 'bez dojazdów')
  if (totals.transfers > 0) parts.push(countLabel(totals.transfers, 'przesiadka', 'przesiadki', 'przesiadek'))
  if (totals.known_cost > 0) parts.push(`koszt ${formatZl(totals.known_cost)}`)
  else if (totals.unknown_cost_items === 0) parts.push('za darmo')
  if (totals.unknown_cost_items > 0) {
    parts.push(`${totals.unknown_cost_items} bez ceny w źródle`)
  }
  return parts
}

/** Panel „Twój plan”: podsumowanie, zmiany jednym kliknięciem, linia tramwajowa i mapa trasy. */
/** Rodzaj rady — ten sam wygląd dla wszystkich, ikonka i etykieta mówią, czego dotyczy. */
function tipKind(text: string): { id: string; icon: string; label: string } {
  const t = text.toLowerCase()
  if (/spóźnien|godzin|czynne|kończy się|czas wizyty|szacowan/.test(t)) return { id: 'time', icon: '⏱', label: 'Czas' }
  if (/cen|zł|płatn|bezpłat|ulg/.test(t)) return { id: 'price', icon: 'zł', label: 'Cena' }
  if (/deszcz|śnieg|opad|pogod|prognoz/.test(t)) return { id: 'weather', icon: '☂', label: 'Pogoda' }
  if (/wózk|barier|dostępn|schod|pieszo/.test(t)) return { id: 'access', icon: '♿', label: 'Dostępność' }
  if (/nie zmieści/.test(t)) return { id: 'dropped', icon: '!', label: 'Plan' }
  return { id: 'info', icon: 'i', label: 'Informacja' }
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
      aria-label={inSheet ? 'Twój plan' : undefined}
      aria-busy={busy}
    >
      <header className="plan__head">
        <div className="plan__identity">
          {!inSheet && <h2 id="plan-title">Twój plan</h2>}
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
                disabled={busy}
                onClick={() => void actions.replan()}
                title="Nowy plan z innymi propozycjami; to, co dodałeś sam, zostaje"
              >
                Ułóż od nowa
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
            <button type="button" className="plan__assistant" onClick={onOpenAssistant}>
              <span className="plan__assistant-orb">
                <Orb agentState={null} colors={['#c8102e', '#d4a017']} />
              </span>
              Asystent
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              className="plan__collapse"
              onClick={onCollapse}
              title="Schowaj panel Twój plan"
              aria-label="Schowaj panel Twój plan"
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
        {busy ? 'Układam plan…' : plan.lastChange ?? ''}
      </p>

      {plan.error && <p className="notice notice--error">{plan.error}</p>}
      {plan.dropped.length > 0 && (
        <p className="notice notice--warn">
          Nie zmieściło się w planie: {plan.dropped.map((title) => `„${title}”`).join(', ')}.
        </p>
      )}

      <div className="plan__band">
        <div className="plan__main">
          {!hasStops ? (
            <div className="plan__empty">
              <p className="plan__empty-title">Twój plan jest pusty</p>
              <p>
                Ułożymy dzień z Twoich godzin i miejsca startu, z dojazdem tramwajem i autobusem. Możesz też
                dodawać propozycje przyciskiem +.
              </p>
              <button
                type="button"
                className="btn btn--primary plan__cta"
                disabled={busy}
                onClick={() => void actions.autoPlan()}
              >
                {busy ? 'Układam plan…' : 'Ułóż plan za mnie'}
              </button>
            </div>
          ) : (
            <>
              {plan.totals && (
                <p className="plan__totals">
                  {summaryParts(plan.totals).join(', ')}
                  {busy && <span className="plan__busy">przeliczam…</span>}
                </p>
              )}
              <PlanReservationReminder items={reservationAlerts} />
              <PlanTimeline />
              {plan.warnings.length > 0 && (
                <details className="plan__warnings">
                  <summary>Warto wiedzieć ({plan.warnings.length})</summary>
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
                  <summary>Plan w kilku zdaniach</summary>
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
        title="Podgląd trasy"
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
