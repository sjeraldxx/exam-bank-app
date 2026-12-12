import { REVEALABLE, type ItemResult, type OsceEvent, type Station } from '../domain/types'
import { newId } from '../events/log'
import { matchItem } from './match'

export interface OsceLine { who: 'you' | 'patient'; text: string; itemId?: string }
export interface OsceState {
  id: string
  stationId: string
  mode: 'app' | 'self'
  startedAt: number
  locked: boolean
  stage: 'encounter' | 'writeup' | 'results'
  revealed: string[]
  log: OsceLine[]
  writeup: { assessment: string; plan: string }
  selfTicks: Record<string, boolean>
  /** Set while paused (ms); time away doesn't count. */
  pausedAt?: number
  pausedMs?: number
}

export const TIME_UP = 'Time is up — finish your write-up.'

export function startStation(station: Station, now: number, mode: 'app' | 'self'): OsceState {
  return {
    id: newId(), stationId: station.id, mode, startedAt: now, locked: mode === 'self',
    stage: mode === 'self' ? 'writeup' : 'encounter', revealed: [],
    log: mode === 'self' ? [] : [{ who: 'patient', text: station.patient.opening }],
    writeup: { assessment: '', plan: '' }, selfTicks: {},
  }
}

const elapsedMs = (s: OsceState, now: number) => (s.pausedAt ?? now) - s.startedAt - (s.pausedMs ?? 0)

export function remaining(s: OsceState, station: Station, now: number): number {
  return Math.max(0, station.minutes * 60 - Math.floor(elapsedMs(s, now) / 1000))
}

export const pauseStation = (s: OsceState, now: number): OsceState => (s.pausedAt ? s : { ...s, pausedAt: now })
export const resumeStation = (s: OsceState, now: number): OsceState =>
  s.pausedAt ? { ...s, pausedAt: undefined, pausedMs: (s.pausedMs ?? 0) + Math.max(0, now - s.pausedAt) } : s

export function lockEncounter(s: OsceState): OsceState {
  return { ...s, locked: true, stage: s.stage === 'encounter' ? 'writeup' : s.stage }
}

export function ask(s: OsceState, station: Station, text: string, now: number): { state: OsceState; reply: string; itemId?: string } {
  const question = text.trim()
  if (s.locked || remaining(s, station, now) <= 0) return { state: lockEncounter(s), reply: TIME_UP }
  if (!question) return { state: s, reply: '' }
  const { item } = matchItem(station, question, new Set(s.revealed), REVEALABLE)
  const reply = item ? item.response : station.fallback
  const revealed = item && !s.revealed.includes(item.id) ? [...s.revealed, item.id] : s.revealed
  const log: OsceLine[] = [...s.log, { who: 'you', text: question }, { who: 'patient', text: reply, itemId: item?.id }]
  return { state: { ...s, revealed, log }, reply, itemId: item?.id }
}

export const setWriteup = (s: OsceState, w: Partial<OsceState['writeup']>): OsceState => ({ ...s, writeup: { ...s.writeup, ...w } })
export const selfTick = (s: OsceState, itemId: string, ticked: boolean): OsceState => ({ ...s, selfTicks: { ...s.selfTicks, [itemId]: ticked } })

export function itemResults(s: OsceState, station: Station): Record<string, ItemResult> {
  const out: Record<string, ItemResult> = {}
  for (const it of station.items) out[it.id] = s.revealed.includes(it.id) ? 'auto' : s.selfTicks[it.id] ? 'self' : 'missed'
  return out
}

export function finishStation(s: OsceState, station: Station, global: number, nowIso: string, device: string): OsceEvent {
  const items = itemResults(s, station)
  const done = Object.values(items).filter((r) => r !== 'missed').length
  const used = Math.floor(elapsedMs(s, new Date(nowIso).getTime()) / 1000)
  return {
    kind: 'osce', id: newId(), at: nowIso, device, stationId: station.id, ward: station.ward, type: station.type, mode: s.mode,
    items, score: station.items.length ? done / station.items.length : 0,
    criticalMissed: station.items.filter((i) => i.critical && items[i.id] === 'missed').map((i) => i.id),
    global: Math.min(5, Math.max(1, Math.round(global))), secondsUsed: Math.max(0, Math.min(station.minutes * 60, used)),
  }
}
