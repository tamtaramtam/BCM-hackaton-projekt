/** Zachód słońca w Europe/Warsaw. Przybliżenie równania NOAA, dość dokładne do „czy już ciemno”. */
export function sunsetHm(isoDate: string, lat: number, lon: number): string | null {
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return null
  const utcNoon = Date.UTC(year, month - 1, day, 12, 0, 0)
  const dayOfYear = Math.floor((utcNoon - Date.UTC(year, 0, 0)) / 86_400_000)
  const lngHour = lon / 15
  const t = dayOfYear + (18 - lngHour) / 24
  const meanAnomaly = 0.9856 * t - 3.289
  const rad = Math.PI / 180
  let sunLong = meanAnomaly + 1.916 * Math.sin(meanAnomaly * rad) + 0.02 * Math.sin(2 * meanAnomaly * rad) + 282.634
  sunLong = ((sunLong % 360) + 360) % 360
  let rightAsc = (Math.atan(0.91764 * Math.tan(sunLong * rad)) * 180) / Math.PI
  rightAsc = ((rightAsc % 360) + 360) % 360
  const longQuad = Math.floor(sunLong / 90) * 90
  const ascQuad = Math.floor(rightAsc / 90) * 90
  rightAsc = (rightAsc + (longQuad - ascQuad)) / 15
  const sinDec = 0.39782 * Math.sin(sunLong * rad)
  const cosDec = Math.cos(Math.asin(sinDec))
  const cosHour =
    (Math.cos(90.833 * rad) - sinDec * Math.sin(lat * rad)) / (cosDec * Math.cos(lat * rad))
  if (cosHour > 1 || cosHour < -1) return null
  const hourAngle = (Math.acos(cosHour) * 180) / Math.PI / 15
  const utcHours = (((hourAngle + rightAsc - 0.06571 * t - 6.622 - lngHour) % 24) + 24) % 24
  const utcMs = Date.UTC(year, month - 1, day, 0, 0, 0) + utcHours * 3_600_000
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Warsaw',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(utcMs))
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00'
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00'
  return `${hour}:${minute}`
}

export function darknessNote(dusk: string | null, timeFrom?: string, timeTo?: string): string {
  if (!dusk) return ''
  const start = timeFrom?.slice(0, 5) || ''
  const end = timeTo?.slice(0, 5) || ''
  if (end && end <= dusk) return `Zmierzch ok. ${dusk}. To okno jest jeszcze za dnia.`
  if ((end && end > dusk) || (start && start >= dusk)) {
    return `Zmierzch ok. ${dusk}. Po tej godzinie jest ciemno: wolę miejsca pod dachem i powiedz, że na zewnątrz będzie ciemno.`
  }
  return `Zmierzch ok. ${dusk}. Jeśli plan wchodzi po tej godzinie, wolę indoor i powiedz, że będzie ciemno.`
}
