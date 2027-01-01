import { localDate, parseLocalDate } from '../domain/config'
import type { Event, ExamDate, PlanEvent, Question, SubjectCode } from '../domain/types'
import type { SubjectReadiness } from './readiness'
import { coverageBank } from './examCoverage'

/** The last two weeks before an exam are kept for review and mock exams, not new questions. */
export const REVIEW_DAYS = 14
export const NEW_MIN = 10
export const NEW_MAX = 150

export function examDates(events: Event[]): ExamDate[] {
  let latest: PlanEvent | undefined
  for (const e of events) if (e.kind === 'plan' && (!latest || latest.at <= e.at)) latest = e
  return [...(latest?.exams ?? [])].filter((x) => x.label && /^\d{4}-\d{2}-\d{2}$/.test(x.date)).sort((a, b) => a.date.localeCompare(b.date))
}

export const daysBetween = (from: string, to: string) => Math.round((parseLocalDate(to).getTime() - parseLocalDate(from).getTime()) / 86400000)

/** The nearest exam on or after today. */
export function nextExam(exams: ExamDate[], today: string): (ExamDate & { daysLeft: number }) | null {
  const e = exams.find((x) => x.date >= today)
  return e ? { ...e, daysLeft: daysBetween(today, e.date) } : null
}

export interface DayPlan {
  exam: ExamDate & { daysLeft: number }
  phase: 'learn' | 'review' | 'exam_day'
  /** Reviews due now. */
  due: number
  /** New questions to see today (0 in the review phase). */
  newTarget: number
  /** New questions already seen today. */
  newDone: number
  dueDone: number
  /** Questions never answered. */
  unseen: number
}

export function dayPlan(bank: Question[], events: Event[], due: string[], today: string): DayPlan | null {
  const exam = nextExam(examDates(events), today)
  if (!exam) return null
  bank = coverageBank(bank, exam.coverage)
  const first = new Map<string, string>()
  let dueDone = 0
  for (const e of events) if (e.kind === 'attempt') {
    const d = localDate(new Date(e.at))
    if (!first.has(e.qid) || first.get(e.qid)! > d) first.set(e.qid, d)
    if (d === today && e.wasDue) dueDone++
  }
  const known = new Set(bank.map((q) => q.id))
  const newDone = [...first].filter(([id, d]) => d === today && known.has(id)).length
  const unseen = bank.filter((q) => !first.has(q.id)).length
  const learnDays = exam.daysLeft - REVIEW_DAYS
  const phase = exam.daysLeft === 0 ? 'exam_day' : learnDays <= 0 ? 'review' : 'learn'
  // Spread what is left (plus what was already done today) over the learning days that remain, today included.
  const newTarget = phase !== 'learn' || unseen + newDone === 0 ? 0
    : Math.min(NEW_MAX, Math.max(NEW_MIN, Math.ceil((unseen + newDone) / learnDays)), unseen + newDone)
  return { exam, phase, due: due.length, newTarget, newDone, dueDone, unseen }
}

/**
 * Unseen questions for today's plan, weighted toward weaker and less-covered subjects.
 * Each subject's share is proportional to (1 − estimate) + (1 − coverage), so a subject you are weak at
 * or have barely started gets more of the day.
 */
export function pickNew(bank: Question[], events: Event[], r: SubjectReadiness[], n: number, rand: () => number): Question[] {
  if (n <= 0) return []
  const seen = new Set<string>()
  for (const e of events) if (e.kind === 'attempt') seen.add(e.qid)
  const pools = new Map<SubjectCode, Question[]>()
  for (const q of bank) if (!seen.has(q.id) && !q.case) pools.set(q.subject, [...(pools.get(q.subject) ?? []), q])
  for (const [s, p] of pools) {
    for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]] }
    pools.set(s, p)
  }
  const weight = new Map<SubjectCode, number>()
  for (const s of pools.keys()) {
    const x = r.find((y) => y.subject === s)
    weight.set(s, x ? (1 - x.estimate) + (1 - x.coverage) + 0.05 : 1)
  }
  const out: Question[] = []
  const taken = new Map<SubjectCode, number>()
  // Fill one at a time, always from the subject furthest below its weighted share.
  while (out.length < n) {
    let best: SubjectCode | null = null
    let bestGap = -Infinity
    const totalW = [...pools.keys()].filter((s) => (pools.get(s)!.length > (taken.get(s) ?? 0))).reduce((a, s) => a + weight.get(s)!, 0)
    if (!totalW) break
    for (const [s, p] of pools) {
      const t = taken.get(s) ?? 0
      if (t >= p.length) continue
      const gap = (weight.get(s)! / totalW) * (out.length + 1) - t
      if (gap > bestGap) { bestGap = gap; best = s }
    }
    if (!best) break
    const t = taken.get(best) ?? 0
    out.push(pools.get(best)![t])
    taken.set(best, t + 1)
  }
  return out
}
