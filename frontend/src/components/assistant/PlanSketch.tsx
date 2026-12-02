import { tr } from '../../i18n/runtime'
import { useDayPlanner } from '../../lib/dayPlanner/useDayPlanner'
import type { PlanItem } from '../../types/dayPlan'

function stopTitle(item: Extract<PlanItem, { kind: 'event' | 'attraction' }>): string {
  return item.kind === 'event' ? item.event.title : item.attraction.name
}

function travelLabel(item: Extract<PlanItem, { kind: 'travel' }>): string {
  const lines = item.lines?.filter(Boolean) ?? []
  if (lines.length > 0) return `${lines.join(', ')} · ${item.duration_min} min`
  return `${tr('onFoot')} ${item.duration_min} min`
}

/** Krótka oś planu w oknie asystenta: godziny i nazwy, bez pełnych kart. */
export function PlanSketch() {
  const { plan } = useDayPlanner()
  const stops = plan.items.filter((item) => item.kind === 'event' || item.kind === 'attraction')

  if (stops.length === 0) {
    return <p className="sketch__empty">{tr('sketchEmpty')}</p>
  }

  return (
    <ol className="sketch" aria-label={tr('sketchAria')}>
      {plan.items.map((item, index) => {
        if (item.kind === 'travel') {
          return (
            <li key={`travel-${index}-${item.depart}`} className="sketch__travel">
              {travelLabel(item)}
            </li>
          )
        }
        if (item.kind === 'break') {
          return (
            <li key={`break-${index}-${item.start}`} className="sketch__travel">
              przerwa {item.minutes} min
            </li>
          )
        }
        if (item.kind !== 'event' && item.kind !== 'attraction') return null
        return (
          <li key={`${item.kind}-${index}-${item.start}`} className="sketch__stop">
            <span className="sketch__time">
              {item.start}–{item.end}
            </span>
            <span className="sketch__title">{stopTitle(item)}</span>
          </li>
        )
      })}
    </ol>
  )
}
