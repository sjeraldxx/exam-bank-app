import type { AttemptEvent, Confidence, Event, MissReason, MissTagEvent, Question } from '../domain/types'

const DAY = 86400000

export interface ConfidenceRow { confidence: Confidence; total: number; correct: number }

/** Accuracy for each confidence level over the last `days` days. */
export function calibration(events: Event[], now: Date, days = 90): ConfidenceRow[] {
  const since = now.getTime() - days * DAY
  const rows: Record<Confidence, ConfidenceRow> = {
    sure: { confidence: 'sure', total: 0, correct: 0 },
    unsure: { confidence: 'unsure', total: 0, correct: 0 },
    guessed: { confidence: 'guessed', total: 0, correct: 0 },
  }
  for (const e of events) {
    if (e.kind !== 'attempt' || new Date(e.at).getTime() < since) continue
    rows[e.confidence].total++
    if (e.correct) rows[e.confidence].correct++
  }
  return [rows.sure, rows.unsure, rows.guessed]
}

/**
 * Questions whose latest answer was wrong while you were sure: confident misconceptions.
 * A question leaves the list once you answer it correctly.
 */
export function overconfident(events: Event[], bank: Question[]): string[] {
  const known = new Set(bank.map((q) => q.id))
  const last = new Map<string, AttemptEvent>()
  for (const e of events) if (e.kind === 'attempt' && known.has(e.qid)) {
    const prev = last.get(e.qid)
    if (!prev || prev.at <= e.at) last.set(e.qid, e)
  }
  return [...last.values()].filter((a) => !a.correct && a.confidence === 'sure').sort((a, b) => (a.at < b.at ? 1 : -1)).map((a) => a.qid)
}

/** Latest tag per (session, question). */
export function missTags(events: Event[]): Map<string, MissTagEvent> {
  const out = new Map<string, MissTagEvent>()
  for (const e of events) if (e.kind === 'misstag') {
    const k = `${e.sessionId}\u0000${e.qid}`
    const prev = out.get(k)
    if (!prev || prev.at <= e.at) out.set(k, e)
  }
  return out
}
export const tagKey = (sessionId: string, qid: string) => `${sessionId}\u0000${qid}`

export const REASON_LABEL: Record<MissReason, string> = {
  gap: "Didn't know it",
  misread: 'Misread the question',
  changed: 'Changed my answer',
  time: 'Ran out of time',
}
export const REASON_ADVICE: Record<MissReason, string> = {
  gap: 'Most misses are content gaps. Spend more time on new questions and recall sheets in your weakest subjects.',
  misread: 'Many misses come from misreading. Read the last line of the stem first, and underline words like "first", "most" and "except".',
  changed: 'You often change right answers to wrong ones. Change an answer only when you find a clear reason in the stem.',
  time: 'Time is costing you points. Do more timed exam and mock blocks, and move on from a hard item instead of stalling.',
}

export interface ReasonSummary { counts: Record<MissReason, number>; total: number; top: MissReason | null }

export function reasonSummary(events: Event[], now: Date, days = 30): ReasonSummary {
  const since = now.getTime() - days * DAY
  const counts: Record<MissReason, number> = { gap: 0, misread: 0, changed: 0, time: 0 }
  for (const t of missTags(events).values()) if (new Date(t.at).getTime() >= since) counts[t.reason]++
  const total = counts.gap + counts.misread + counts.changed + counts.time
  const top = total ? (Object.keys(counts) as MissReason[]).sort((a, b) => counts[b] - counts[a])[0] : null
  return { counts, total, top }
}
