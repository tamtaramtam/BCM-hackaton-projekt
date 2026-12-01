import type { ModifierId } from '../../types/dayPlan'

/**
 * Proste polecenia dla asystenta (bez modelu językowego): fraza → zmiana planu.
 * Backend ma te same modyfikatory (GET /api/plan/modifiers), więc nic tu nie zgadujemy.
 */
export type AssistantCommand =
  | { kind: 'modifiers'; ids: ModifierId[] }
  | { kind: 'autoplan' }
  | { kind: 'undo' }
  | { kind: 'clear' }
  | { kind: 'help' }
  | { kind: 'unknown' }

const MODIFIER_RULES: Array<{ id: ModifierId; patterns: RegExp[] }> = [
  { id: 'closer', patterns: [/blizej/, /blisko/, /niedaleko/, /krotsz\w* dojazd/] },
  { id: 'no_evening', patterns: [/bez wieczor/, /nie wieczor/, /wczesniej konc/, /bez nocy/] },
  { id: 'cheaper', patterns: [/taniej/, /za darmo/, /bezplat/, /darmow/, /tanio/] },
  { id: 'indoor_only', patterns: [/pod dachem/, /\bpada\b/, /deszcz/, /w srodku/, /w budynku/] },
  { id: 'fewer_transfers', patterns: [/bez przesiad/, /mniej przesiad/] },
  { id: 'slower', patterns: [/wolniej/, /spokojn/, /mniej chodz/, /wolne tempo/] },
  { id: 'shorter', patterns: [/krocej/, /mniej punkt/, /krotsz\w* plan/] },
]

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseCommand(text: string): AssistantCommand {
  const value = normalize(text)
  if (!value) return { kind: 'unknown' }
  if (/\bcofnij\b|przywroc/.test(value)) return { kind: 'undo' }
  if (/wyczysc|usun (caly )?plan|zacznij od nowa/.test(value)) return { kind: 'clear' }
  const ids = MODIFIER_RULES.filter((rule) => rule.patterns.some((pattern) => pattern.test(value))).map(
    (rule) => rule.id,
  )
  if (ids.length > 0) return { kind: 'modifiers', ids }
  if (/plan|uloz|zaplanuj|co (mo\w+ )?(robic|porobic|zrobic)|pomysl|propozyc/.test(value)) {
    return { kind: 'autoplan' }
  }
  if (/pomoc|co umiesz|jak dziala/.test(value)) return { kind: 'help' }
  return { kind: 'unknown' }
}

export const COMMAND_HELP =
  'Umiem: **ułóż plan**, **coś bliżej**, **bez wieczoru**, **taniej**, **pod dachem**, **bez przesiadek**, **wolniej**, **krócej** i **cofnij**. Dzień, godziny i miejsce startu ustawiasz na górze strony.'
