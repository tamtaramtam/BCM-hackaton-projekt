import type { PlanAttractionItem, PlanBreakItem, PlanEventItem, PlanItem, PlanStop } from '../types/dayPlan'

export function stayLabel(stop: PlanStop): string {
  if (stop.visitUserSet) {
    const was =
      stop.visitBaseline != null && stop.visitBaseline !== stop.visitMinutes
        ? `, było ${stop.visitBaseline}`
        : ''
    return `pobyt ${stop.visitMinutes} min (użytkownik zmienił${was})`
  }
  if (stop.visitEstimated) return `pobyt ${stop.visitMinutes} min (szacunek)`
  if (stop.visitKnown === false) return 'pobyt: brak'
  if (stop.kind === 'attraction') return `pobyt ok. ${stop.visitMinutes} min`
  return `pobyt ${stop.visitMinutes} min`
}

function userEditNote(stops: PlanStop[]): string | null {
  const edited = stops.filter((stop) => stop.visitUserSet || stop.startUserSet)
  if (edited.length === 0) return null
  return 'Użytkownik zmienił plan ręcznie. Zostaw jego czas i kolejność. Układaj resztę po nowym końcu, nie wracaj do poprzedniego szacunku.'
}

export function formatPlanForAgent(plan: {
  date: string
  timeFrom: string
  timeTo: string
  stops: PlanStop[]
  items?: PlanItem[]
}): string {
  const header = `Dzień ${plan.date}. Okno ${plan.timeFrom}–${plan.timeTo}.`
  if (plan.stops.length === 0) return `${header} Plan pusty.`

  const visits = (plan.items ?? []).filter((item) => item.kind === 'event' || item.kind === 'attraction')
  if (visits.length === 0) {
    const lines = plan.stops.map((stop, index) => {
      const start = stop.startUserSet && stop.preferredStart ? ` | start ${stop.preferredStart} (użytkownik zmienił)` : ''
      return `${index + 1}. ${stop.key} | ${stop.title} | ${stayLabel(stop)}${start}`
    })
    const note = userEditNote(plan.stops)
    return `${header}\n${lines.join('\n')}\nKolejny punkt dawaj zaraz po pobycie.${note ? `\n${note}` : ''}`
  }

  const lines: string[] = []
  let pendingTravel: string | null = null
  let order = 0
  for (const item of plan.items ?? []) {
    if (item.kind === 'travel') {
      pendingTravel = `dojazd ${item.duration_min} min`
      continue
    }
    if (item.kind !== 'event' && item.kind !== 'attraction') continue
    order += 1
    const key = item.kind === 'event' ? `event:${item.event.id}` : `attraction:${item.attraction.id}`
    const title = item.kind === 'event' ? item.event.title : item.attraction.name
    const stop = plan.stops.find((entry) => entry.key === key)
    const stay = stop ? stayLabel(stop) : `pobyt ${minutesBetween(item.start, item.end)} min`
    const travel = pendingTravel ? `${pendingTravel} → ` : ''
    const startNote = stop?.startUserSet ? ' | start użytkownika' : ''
    lines.push(`${order}. ${travel}${key} | ${title} | ${item.start}–${item.end} | ${stay}${startNote}`)
    pendingTravel = null
  }
  const last = visits[visits.length - 1]
  const note = userEditNote(plan.stops)
  const overflow = pastWindow(plan.timeTo, last.end)
  const gaps = gapNotes(plan.items ?? [])
  return (
    `${header}\n${lines.join('\n')}\n` +
    `Ostatni punkt kończy się o ${last.end}. Kolejny punkt, o który prosi użytkownik, dawaj zaraz po tym czasie — dojazd doliczy oś.` +
    (gaps.length ? `\n${gaps.join('\n')}` : '') +
    (overflow ? `\n${overflow}` : '') +
    (note ? `\n${note}` : '')
  )
}

const GAP_MINUTES = 40

function visitIdentity(item: PlanEventItem | PlanAttractionItem): { key: string; title: string } {
  if (item.kind === 'event') return { key: `event:${item.event.id}`, title: item.event.title }
  return { key: `attraction:${item.attraction.id}`, title: item.attraction.name }
}

/** Wolne minuty między końcem punktu a wyjazdem do następnego. Krótki luz przy dojeździe pomija. */
function gapNotes(items: PlanItem[]): string[] {
  const notes: string[] = []
  let previous: { key: string; title: string } | null = null
  let beforeLeave: PlanBreakItem | null = null
  let frozen: PlanBreakItem | null = null

  for (const item of items) {
    if (item.kind === 'break') {
      beforeLeave = item
      continue
    }
    if (item.kind === 'travel') {
      frozen = beforeLeave
      beforeLeave = null
      continue
    }
    if (item.kind !== 'event' && item.kind !== 'attraction') continue
    const current = visitIdentity(item)
    if (previous && frozen && frozen.minutes >= GAP_MINUTES) {
      notes.push(
        `Dziura ${frozen.start}–${frozen.end} (${frozen.minutes} min) między ${previous.key} „${previous.title}” a ${current.key} „${current.title}”. ` +
          `Wolny czas przed wyjazdem do następnego punktu. Zaproponuj jedną aktywność, która zmieści się tu razem z dojazdami. ` +
          `Szukaj time_from ${frozen.start} time_to ${frozen.end}. Dopisz after_id=${previous.key} dopiero gdy użytkownik się zgodzi.`,
      )
    }
    previous = current
    frozen = null
    beforeLeave = null
  }

  notes.sort((a, b) => {
    const minutes = (line: string) => Number(/\((\d+) min\)/.exec(line)?.[1] ?? 0)
    return minutes(b) - minutes(a)
  })
  return notes
}

function pastWindow(timeTo: string, lastEnd: string): string | null {
  const read = (value: string) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
    if (!match) return null
    return Number(match[1]) * 60 + Number(match[2])
  }
  const end = read(lastEnd)
  const limit = read(timeTo)
  if (end == null || limit == null || end <= limit) return null
  return (
    `Plan wychodzi poza okno: koniec o ${lastEnd}, a okno jest do ${timeTo}. ` +
    `Zapytaj, czy usunąć ostatni punkt, czy wydłużyć time_to. Nie ucinaj po cichu.`
  )
}

function minutesBetween(start: string, end: string): number {
  const read = (value: string) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(value)
    if (!match) return null
    return Number(match[1]) * 60 + Number(match[2])
  }
  const from = read(start)
  const to = read(end)
  if (from == null || to == null || to <= from) return 0
  return to - from
}
