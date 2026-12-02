/** Godziny otwarcia z OpenStreetMap („Mo-Th,Su 09:00-22:00; Fr-Sa 09:00-24:00”) po polsku. */

const DAYS: Record<string, string> = {
  Mo: 'pon.',
  Tu: 'wt.',
  We: 'śr.',
  Th: 'czw.',
  Fr: 'pt.',
  Sa: 'sob.',
  Su: 'niedz.',
  PH: 'święta',
  SH: 'ferie',
}

const MONTHS: Record<string, string> = {
  Jan: 'sty',
  Feb: 'lut',
  Mar: 'mar',
  Apr: 'kwi',
  May: 'maj',
  Jun: 'cze',
  Jul: 'lip',
  Aug: 'sie',
  Sep: 'wrz',
  Oct: 'paź',
  Nov: 'lis',
  Dec: 'gru',
}

function translateRule(rule: string): string {
  const trimmed = rule.trim()
  if (!trimmed) return ''
  if (/^24\/7$/i.test(trimmed)) return 'całą dobę'
  return trimmed
    .replace(/\b24\/7\b/g, 'całą dobę')
    .replace(/\b(off|closed)\b/gi, 'nieczynne')
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)\b/g, (day) => DAYS[day] ?? day)
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, (month) => MONTHS[month] ?? month)
    .replace(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g, '$1–$2')
    .replace(/([a-ząćęłńóśźż.])-(?=[a-ząćęłńóśźż])/gi, '$1–')
    .replace(/,(?=\S)/g, ', ')
}

export function formatOpeningHours(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  const rules = raw
    .split(';')
    .map(translateRule)
    .filter(Boolean)
  return rules.length > 0 ? rules.join('\n') : null
}

/** „ok. 45 min”, „ok. 1 godz.”, „ok. 1,5 godz.” */
export function formatVisitTime(minutes: number | null | undefined): string | null {
  if (minutes == null || minutes <= 0) return null
  if (minutes < 60) return `ok. ${Math.round(minutes)} min`
  const hours = Math.round((minutes / 60) * 2) / 2
  return `ok. ${String(hours).replace('.', ',')} godz.`
}
