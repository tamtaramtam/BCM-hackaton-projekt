import { supabase } from '../supabase'
import type { PlanStop } from '../../types/dayPlan'
import type { SavedDay, StartPoint } from './types'

const LEGACY_KEY = 'gdansk-saved-days'
const COOKIE = 'gdansk_plans'
const CHUNK_CHARS = 350
const MAX_CHUNKS = 40
const MAX_AGE_SECONDS = 60 * 60 * 24 * 180

function readRawCookie(name: string): string | null {
  const prefix = `${encodeURIComponent(name)}=`
  const parts = document.cookie.split('; ')
  for (const part of parts) {
    if (part.startsWith(prefix)) return decodeURIComponent(part.slice(prefix.length))
  }
  return null
}

function writeCookie(name: string, value: string) {
  document.cookie = [
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${MAX_AGE_SECONDS}`,
    'SameSite=Lax',
  ].join('; ')
}

function clearCookie(name: string) {
  document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; SameSite=Lax`
}

function isStop(value: unknown): value is PlanStop {
  if (!value || typeof value !== 'object') return false
  const stop = value as PlanStop
  return (
    typeof stop.key === 'string' &&
    (stop.kind === 'event' || stop.kind === 'attraction') &&
    typeof stop.title === 'string' &&
    typeof stop.lat === 'number' &&
    typeof stop.lon === 'number'
  )
}

function isStart(value: unknown): value is StartPoint {
  if (!value || typeof value !== 'object') return false
  const start = value as StartPoint
  return typeof start.lat === 'number' && typeof start.lon === 'number' && typeof start.name === 'string'
}

export function parseSavedDays(value: unknown): SavedDay[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((day): day is SavedDay => {
      if (!day || typeof day !== 'object') return false
      const row = day as SavedDay
      return (
        typeof row.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        typeof row.timeFrom === 'string' &&
        typeof row.timeTo === 'string' &&
        isStart(row.start) &&
        Array.isArray(row.stops) &&
        row.stops.length > 0 &&
        row.stops.every(isStop)
      )
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

function readLegacy(): SavedDay[] {
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return []
    return parseSavedDays(JSON.parse(raw))
  } catch {
    return []
  }
}

/** Plany gościa. Stary zapis z localStorage przenosi do ciasteczka. */
export function loadGuestPlans(): SavedDay[] {
  const count = Number(readRawCookie(`${COOKIE}_n`))
  if (Number.isFinite(count) && count > 0) {
    let json = ''
    for (let index = 0; index < count; index += 1) {
      const part = readRawCookie(`${COOKIE}_${index}`)
      if (part == null) return []
      json += part
    }
    try {
      return parseSavedDays(JSON.parse(json))
    } catch {
      return []
    }
  }

  const legacy = readLegacy()
  if (legacy.length > 0) saveGuestPlans(legacy)
  return legacy
}

function clearGuestPlans() {
  const previous = Number(readRawCookie(`${COOKIE}_n`))
  const count = Number.isFinite(previous) ? previous : MAX_CHUNKS
  clearCookie(`${COOKIE}_n`)
  for (let index = 0; index < Math.max(count, 0); index += 1) clearCookie(`${COOKIE}_${index}`)
  try {
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    // tryb prywatny
  }
}

export function saveGuestPlans(days: SavedDay[]) {
  const clean = parseSavedDays(days)
  if (clean.length === 0) {
    clearGuestPlans()
    return
  }

  let payload = clean
  let parts = chunk(JSON.stringify(payload))
  if (parts.length > MAX_CHUNKS) {
    payload = slimDays(payload)
    parts = chunk(JSON.stringify(payload))
  }
  while (parts.length > MAX_CHUNKS && payload.length > 1) {
    payload = payload.slice(1)
    parts = chunk(JSON.stringify(payload))
  }
  if (parts.length > MAX_CHUNKS) {
    console.warn('Plan gościa nie mieści się w ciasteczkach.')
    return
  }

  const previous = Number(readRawCookie(`${COOKIE}_n`))
  writeCookie(`${COOKIE}_n`, String(parts.length))
  parts.forEach((part, index) => writeCookie(`${COOKIE}_${index}`, part))
  const stale = Number.isFinite(previous) ? previous : 0
  for (let index = parts.length; index < stale; index += 1) clearCookie(`${COOKIE}_${index}`)
  try {
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    // tryb prywatny
  }
}

function slimDays(days: SavedDay[]): SavedDay[] {
  const copy = JSON.parse(JSON.stringify(days)) as SavedDay[]
  for (const day of copy) {
    for (const stop of day.stops) {
      shorten(stop.event, 'description')
      shorten(stop.attraction, 'description')
    }
  }
  return copy
}

function shorten(record: object | undefined, key: string) {
  if (!record) return
  const value = (record as Record<string, unknown>)[key]
  if (typeof value === 'string' && value.length > 240) {
    ;(record as Record<string, unknown>)[key] = `${value.slice(0, 240)}…`
  }
}

function chunk(json: string): string[] {
  const parts: string[] = []
  let index = 0
  while (index < json.length) {
    let end = Math.min(index + CHUNK_CHARS, json.length)
    const tail = json.charCodeAt(end - 1)
    if (end < json.length && tail >= 0xd800 && tail <= 0xdbff) end -= 1
    if (end <= index) end = index + 1
    parts.push(json.slice(index, end))
    index = end
  }
  return parts
}

/** Konto wygrywa, gdy ten sam dzień jest i tu, i w ciasteczku. */
export function mergePlans(account: SavedDay[], guest: SavedDay[]): SavedDay[] {
  const byDate = new Map<string, SavedDay>()
  for (const day of guest) byDate.set(day.date, day)
  for (const day of account) byDate.set(day.date, day)
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

type PlanRow = {
  plan_date: string
  time_from: string
  time_to: string
  start: StartPoint
  stops: PlanStop[]
}

export async function loadAccountPlans(userId: string): Promise<SavedDay[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('user_plans')
    .select('plan_date, time_from, time_to, start, stops')
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
  return parseSavedDays(
    ((data ?? []) as PlanRow[]).map((row) => ({
      date: String(row.plan_date).slice(0, 10),
      timeFrom: row.time_from,
      timeTo: row.time_to,
      start: row.start,
      stops: row.stops,
    })),
  )
}

type Job = { userId: string; days: SavedDay[] }
let queued: Job | null = null
let running = false
let flushTimer: number | null = null

export function queueAccountPlans(userId: string, days: SavedDay[]) {
  queued = { userId, days: parseSavedDays(days) }
  if (flushTimer != null) window.clearTimeout(flushTimer)
  flushTimer = window.setTimeout(() => {
    flushTimer = null
    void drainAccountPlans()
  }, 500)
}

export async function flushAccountPlans() {
  if (flushTimer != null) {
    window.clearTimeout(flushTimer)
    flushTimer = null
  }
  await drainAccountPlans()
}

async function drainAccountPlans() {
  if (running) return
  running = true
  try {
    while (queued) {
      const job = queued
      queued = null
      try {
        await writeAccountPlans(job.userId, job.days)
      } catch (err) {
        console.warn('Nie udało się zapisać planu na koncie:', err)
      }
    }
  } finally {
    running = false
    if (queued) void drainAccountPlans()
  }
}

export async function saveAccountPlans(userId: string, days: SavedDay[]) {
  await writeAccountPlans(userId, days)
}

async function writeAccountPlans(userId: string, days: SavedDay[]) {
  if (!supabase) throw new Error('Supabase nie jest skonfigurowane.')
  const clean = parseSavedDays(days)
  if (clean.length > 0) {
    const { error } = await supabase.from('user_plans').upsert(
      clean.map((day) => ({
        user_id: userId,
        plan_date: day.date,
        time_from: day.timeFrom,
        time_to: day.timeTo,
        start: day.start,
        stops: day.stops,
      })),
      { onConflict: 'user_id,plan_date' },
    )
    if (error) throw new Error(error.message)
  }

  const dates = clean.map((day) => day.date)
  const remove = supabase.from('user_plans').delete().eq('user_id', userId)
  const { error: deleteError } =
    dates.length === 0 ? await remove : await remove.not('plan_date', 'in', `(${dates.join(',')})`)
  if (deleteError) throw new Error(deleteError.message)
}

/** Wstawia albo usuwa jeden dzień. Zwraca tę samą tablicę, gdy nic się nie zmieniło. */
export function withDay(days: SavedDay[], date: string, day: SavedDay | null): SavedDay[] {
  const keep = day != null && day.stops.length > 0
  const exists = days.some((item) => item.date === date)
  if (!keep && !exists) return days
  const rest = days.filter((item) => item.date !== date)
  const next = keep && day ? [...rest, day] : rest
  next.sort((a, b) => a.date.localeCompare(b.date))
  return next
}
