import { SUBJECT_CODES } from '../domain/config'
import type { Event, MockBlockEvent, Question, SubjectCode } from '../domain/types'

/** PLE pass rule: a general average of at least 75% with no subject below 50%. */
export const PASS_AVERAGE = 0.75
export const SUBJECT_FLOOR = 0.5
/** Below this a subject is "at risk" of falling under the floor on a bad day. */
export const AT_RISK = 0.6

const DAY = 86400000
/** How far back answers count toward the estimate. */
export const WINDOW_DAYS = 90
/** Prior: the estimate starts at 50% and needs about this many answers to move away from it. */
const PRIOR_N = 10
const PRIOR_P = 0.5
/** A mock block counts as this many ordinary answers, since it is taken under board conditions. */
const MOCK_WEIGHT = 2

export type SubjectState = 'no_data' | 'early' | 'below_floor' | 'at_risk' | 'ok' | 'strong'
/** Fewer answers than this and the estimate is too uncertain to flag a subject either way. */
export const MIN_EVIDENCE = 10

export interface SubjectReadiness {
  subject: SubjectCode
  /** Estimated board score for the subject, 0–1. */
  estimate: number
  /** Answers (plus weighted mock items) the estimate rests on. */
  evidence: number
  /** Share of the subject's questions answered at least once. */
  coverage: number
  answered: number
  total: number
  state: SubjectState
}

export interface BoardVerdict {
  average: number
  /** Subjects whose estimate is under the 50% floor. */
  belowFloor: SubjectCode[]
  passes: boolean
}

export function verdict(scores: { subject: SubjectCode; score: number }[]): BoardVerdict {
  const average = scores.length ? scores.reduce((a, s) => a + s.score, 0) / scores.length : 0
  const belowFloor = scores.filter((s) => s.score < SUBJECT_FLOOR).map((s) => s.subject)
  return { average, belowFloor, passes: scores.length > 0 && average >= PASS_AVERAGE && belowFloor.length === 0 }
}

function stateOf(estimate: number, evidence: number): SubjectState {
  if (evidence < 1) return 'no_data'
  if (evidence < MIN_EVIDENCE) return 'early'
  if (estimate < SUBJECT_FLOOR) return 'below_floor'
  if (estimate < AT_RISK) return 'at_risk'
  if (estimate >= 0.85) return 'strong'
  return 'ok'
}

export function readiness(bank: Question[], events: Event[], now: Date): SubjectReadiness[] {
  const subjectOf = new Map(bank.map((q) => [q.id, q.subject]))
  const since = now.getTime() - WINDOW_DAYS * DAY
  const right = new Map<SubjectCode, number>()
  const tries = new Map<SubjectCode, number>()
  const seen = new Map<SubjectCode, Set<string>>()
  const add = (m: Map<SubjectCode, number>, k: SubjectCode, n: number) => m.set(k, (m.get(k) ?? 0) + n)
  for (const e of events) {
    if (e.kind === 'attempt') {
      const s = subjectOf.get(e.qid)
      if (!s) continue
      const set = seen.get(s) ?? new Set<string>()
      set.add(e.qid)
      seen.set(s, set)
      if (new Date(e.at).getTime() < since) continue
      add(tries, s, 1)
      if (e.correct) add(right, s, 1)
    } else if (e.kind === 'mockblock' && e.total > 0 && new Date(e.at).getTime() >= since) {
      const m = e as MockBlockEvent
      add(tries, m.subject, m.total * MOCK_WEIGHT)
      add(right, m.subject, m.correct * MOCK_WEIGHT)
    }
  }
  return SUBJECT_CODES.filter((s) => bank.some((q) => q.subject === s)).map((subject) => {
    const n = tries.get(subject) ?? 0
    const k = right.get(subject) ?? 0
    const estimate = (k + PRIOR_P * PRIOR_N) / (n + PRIOR_N)
    const total = bank.filter((q) => q.subject === subject).length
    const answered = seen.get(subject)?.size ?? 0
    return { subject, estimate, evidence: n, coverage: total ? answered / total : 0, answered, total, state: stateOf(estimate, n) }
  })
}

/** Projected board result from the per-subject estimates; null until every subject has some answers. */
export function projection(r: SubjectReadiness[]): BoardVerdict | null {
  if (!r.length || r.some((s) => s.evidence < 1)) return null
  return verdict(r.map((s) => ({ subject: s.subject, score: s.estimate })))
}
