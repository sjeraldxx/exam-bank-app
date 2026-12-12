import { localDate, parseLocalDate } from '../domain/config'
import type { Event } from '../domain/types'

function studyDays(events: Event[]): Set<string> {
  const days = new Set<string>()
  for (const e of events) if (e.kind === 'attempt') days.add(localDate(new Date(e.at)))
  return days
}
const shift = (day: string, by: number) => { const d = parseLocalDate(day); d.setDate(d.getDate() + by); return localDate(d) }

/** Consecutive days with ≥1 answer, ending today (or yesterday, since today isn't over). */
export function streak(events: Event[], today: string): number {
  const days = studyDays(events)
  let cur = days.has(today) ? today : shift(today, -1)
  let n = 0
  while (days.has(cur)) { n++; cur = shift(cur, -1) }
  return n
}

export function lastActiveDay(events: Event[], before: string): string | undefined {
  let best: string | undefined
  for (const d of studyDays(events)) if (d < before && (!best || d > best)) best = d
  return best
}
