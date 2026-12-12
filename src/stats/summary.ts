import { addDays, localDate, parseLocalDate, SUBJECTS, weekStart } from '../domain/config'
import type { CheckinEvent, Event, Goal, Question } from '../domain/types'
import { buildSchedule, dueIds } from '../srs/scheduler'
import type { confusionPairs, topicStatuses } from './coverage'

export type Period = 'week' | 'month' | 'year'
export interface DaySummary { date: string; dayType?: 'lockin' | 'light'; goal?: Goal; done: number; kept?: boolean }
export interface Summary {
  from: string; to: string; questions: number; accuracy: number; lockinDays: number; lockinKept: number
  goalTotal: number; fixedFinished: number; fixedAbandoned: number; reviewsCleared: number; days: DaySummary[]
}

export function periodRange(period: Period, anchor: string): { from: string; to: string } {
  if (period === 'week') {
    const from = weekStart(anchor)
    return { from, to: addDays(from, 6) }
  }
  const d = parseLocalDate(anchor)
  if (period === 'month') {
    const from = localDate(new Date(d.getFullYear(), d.getMonth(), 1))
    return { from, to: localDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }
  }
  return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` }
}

const endOfDay = (date: string) => {
  const d = parseLocalDate(date)
  d.setHours(23, 59, 59, 999)
  return d
}

export function goalKept(goal: Goal, date: string, events: Event[], bank: Question[]): boolean {
  const upto = endOfDay(date).getTime()
  const attempts = events.filter((e) => e.kind === 'attempt' && new Date(e.at).getTime() <= upto)
  if (goal.kind === 'osce') return events.filter((e) => e.kind === 'osce' && localDate(new Date(e.at)) === date).length >= goal.n
  if (goal.kind === 'count') return attempts.filter((e) => localDate(new Date(e.at)) === date).length >= goal.n
  if (goal.kind === 'topics') {
    const qs = bank.filter((q) => goal.topics.includes(q.topic))
    const seen = new Set(attempts.map((e) => (e.kind === 'attempt' ? e.qid : '')))
    return qs.length > 0 && qs.every((q) => seen.has(q.id))
  }
  return dueIds(buildSchedule(attempts), endOfDay(date)).length === 0
}

export function summarize(events: Event[], period: Period, anchorDate: string, bank: Question[] = []): Summary {
  const { from, to } = periodRange(period, anchorDate)
  const inRange = (date: string) => date >= from && date <= to
  const checkins = new Map<string, CheckinEvent>()
  for (const e of events) if (e.kind === 'checkin' && inRange(e.date)) {
    const prev = checkins.get(e.date)
    if (!prev || prev.at <= e.at) checkins.set(e.date, e)
  }
  const doneByDay = new Map<string, number>()
  let questions = 0, correct = 0, fixedFinished = 0, fixedAbandoned = 0, reviewsCleared = 0
  for (const e of events) {
    const date = localDate(new Date(e.at))
    if (!inRange(date)) continue
    if (e.kind === 'attempt') {
      questions++
      if (e.correct && e.confidence !== 'guessed') correct++
      if (e.wasDue) reviewsCleared++
      doneByDay.set(date, (doneByDay.get(date) ?? 0) + 1)
    } else if (e.kind === 'session' && e.fixed) {
      if (e.status === 'finished') fixedFinished++
      else fixedAbandoned++
    }
  }
  const days: DaySummary[] = []
  let lockinDays = 0, lockinKept = 0, goalTotal = 0
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const c = checkins.get(d)
    const day: DaySummary = { date: d, done: doneByDay.get(d) ?? 0 }
    if (c) {
      day.dayType = c.dayType
      if (c.goal) day.goal = c.goal
      if (c.dayType === 'lockin') {
        lockinDays++
        if (c.goal?.kind === 'count') goalTotal += c.goal.n
        day.kept = c.goal ? goalKept(c.goal, d, events, bank) : day.done > 0
        if (day.kept) lockinKept++
      }
    }
    days.push(day)
  }
  return { from, to, questions, accuracy: questions ? correct / questions : 0, lockinDays, lockinKept, goalTotal, fixedFinished, fixedAbandoned, reviewsCleared, days }
}

export function weakSpotExport(
  statuses: ReturnType<typeof topicStatuses>,
  pairs: ReturnType<typeof confusionPairs>,
): string {
  const weak = [...statuses.entries()].filter(([, s]) => s.status === 'weak')
  const lines = ['Weak topics:']
  if (!weak.length) lines.push('- (none right now)')
  for (const [topic, s] of weak) lines.push(`- ${topic} (${SUBJECTS[s.subject].name}, recent accuracy ${Math.round(s.recentAcc * 100)}%)`)
  lines.push('', 'Confusion pairs:')
  if (!pairs.length) lines.push('- (none right now)')
  for (const p of pairs) lines.push(`- ${p.a} vs ${p.b} (×${p.count})`)
  lines.push(
    '',
    'Please write 10 PLE-style questions per weak topic and 5 compare-and-contrast questions per pair in Exam Bank CSV v1.',
  )
  return lines.join('\n')
}
