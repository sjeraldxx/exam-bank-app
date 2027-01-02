import type { Event } from '../domain/types'

export function newId(): string {
  return crypto.randomUUID()
}

export function toJsonl(events: Event[]): string {
  return events.map((e) => JSON.stringify(e)).join('\n') + (events.length ? '\n' : '')
}

export function fromJsonl(text: string): Event[] {
  const out: Event[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const e = JSON.parse(line)
      if (e && typeof e.id === 'string' && typeof e.kind === 'string' && typeof e.at === 'string') out.push(e)
    } catch {
      /* skip malformed line */
    }
  }
  return out
}

export function mergeEvents(...lists: Event[][]): Event[] {
  const byId = new Map<string, Event>()
  for (const list of lists) for (const e of list) byId.set(e.id, e)
  return [...byId.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))
}

export function safeDevice(device: string): string {
  return device.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'device'
}

export function eventFilePath(device: string, at: string): string {
  return `history/${safeDevice(device)}/${at.slice(0, 7)}.jsonl`
}

export function verifiedOverlay(events: Event[]): Map<string, boolean> {
  const out = new Map<string, boolean>()
  for (const e of mergeEvents(events)) if (e.kind === 'verify') out.set(e.qid, e.verified)
  return out
}

/** Events from a backup that this device doesn't have yet (duplicates in the backup counted once). */
export function restorable(existing: Event[], incoming: Event[]): Event[] {
  const seen = new Set(existing.map((e) => e.id))
  const out: Event[] = []
  for (const e of incoming) if (!seen.has(e.id)) { seen.add(e.id); out.push(e) }
  return out
}

/** Fields each known kind must carry; strings unless marked. Used to screen records from backup files. */
const REQUIRED: Record<string, string[]> = {
  attempt: ['qid', 'sessionId'], checkin: ['date'], session: ['sessionId'], verify: ['qid'], flag: ['qid'], osce: ['stationId'],
  profile: ['name'], plan: ['exams[]'], misstag: ['qid'], mock: ['mockId'], mockblock: ['mockId'], notemark: ['sha', 'markId'],
  notetag: ['sha'], noteread: ['sha'], template: ['template{}'], daytype: ['date'], blockedit: ['date', 'ref'], calitem: ['itemId'],
  blockstatus: ['date', 'ref'], lessonstep: ['lessonId'], lessondone: ['lessonId'], recall: ['itemId', 'rating'],
  teachback: ['qid', 'text'], goals: [], roadmap: ['milestones[]'],
}
export function validEvent(e: Event): boolean {
  const need = REQUIRED[e.kind]
  if (!need || typeof e.device !== 'string' || Number.isNaN(Date.parse(e.at))) return false
  const r = e as unknown as Record<string, unknown>
  return need.every((f) => f.endsWith('[]') ? Array.isArray(r[f.slice(0, -2)]) : f.endsWith('{}') ? !!r[f.slice(0, -2)] && typeof r[f.slice(0, -2)] === 'object' : typeof r[f] === 'string')
}
