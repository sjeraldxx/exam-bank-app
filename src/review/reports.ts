import type { Event, FlagEvent, Question } from '../domain/types'

export interface Fix { note: string; at: string }
export type Fixes = Record<string, Fix>
export const FIXES_PATH = 'reports/fixes.json'

/** The fixes file from the data repo (flag id → what was changed). Anything malformed is ignored. */
export function parseFixes(json: string): Fixes {
  let j: unknown
  try { j = JSON.parse(json) } catch { return {} }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return {}
  const out: Fixes = {}
  for (const [id, v] of Object.entries(j as Record<string, unknown>)) {
    const f = v as Partial<Fix> | null
    if (f && typeof f === 'object' && typeof f.note === 'string' && typeof f.at === 'string') out[id] = { note: f.note, at: f.at }
  }
  return out
}

/** The student's reports, newest first, each with its question (if still in the bank) and its fix (if any). */
export function myReports(events: Event[], fixes: Fixes, bank: Question[]): { flag: FlagEvent; q?: Question; fix?: Fix }[] {
  const byId = new Map(bank.map((q) => [q.id, q]))
  return events.filter((e): e is FlagEvent => e.kind === 'flag').sort((a, b) => b.at.localeCompare(a.at)).map((flag) => ({ flag, q: byId.get(flag.qid), fix: fixes[flag.id] }))
}
