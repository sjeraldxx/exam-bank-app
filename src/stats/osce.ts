import type { Event, OsceEvent, Station, Ward } from '../domain/types'
import { WARDS } from '../domain/types'

const DAY = 86400000
export const REDO_SCORE = 0.7
export const REDO_AFTER_DAYS = 3

export function latestByStation(events: Event[]): Map<string, OsceEvent> {
  const out = new Map<string, OsceEvent>()
  for (const e of events) {
    if (e.kind !== 'osce') continue
    const prev = out.get(e.stationId)
    if (!prev || prev.at <= e.at) out.set(e.stationId, e)
  }
  return out
}

const needsRedo = (e: OsceEvent) => e.score < REDO_SCORE || e.criticalMissed.length > 0

export function osceSummary(stations: Station[], events: Event[]) {
  const latest = latestByStation(events)
  const out = new Map<Ward, { done: number; total: number; avg: number; criticalMisses: number; weakest: string[] }>()
  for (const w of WARDS) {
    const mine = stations.filter((s) => s.ward === w)
    const tries = mine.map((s) => latest.get(s.id)).filter((e): e is OsceEvent => !!e)
    out.set(w, {
      done: tries.length,
      total: mine.length,
      avg: tries.length ? tries.reduce((a, e) => a + e.score, 0) / tries.length : 0,
      criticalMisses: tries.reduce((a, e) => a + e.criticalMissed.length, 0),
      weakest: tries.filter(needsRedo).sort((a, b) => a.score - b.score).map((e) => e.stationId),
    })
  }
  return out
}

/** Stations whose latest attempt scored under 70% or missed a critical item, at least 3 days ago. */
export function redoList(stations: Station[], events: Event[], now: Date): Station[] {
  const latest = latestByStation(events)
  return stations.filter((s) => {
    const e = latest.get(s.id)
    return !!e && needsRedo(e) && now.getTime() - new Date(e.at).getTime() >= REDO_AFTER_DAYS * DAY
  })
}
