import { addDays, localDate } from '../domain/config'
import type { AttemptEvent, Event, GoalsEvent } from '../domain/types'
import { dayPlan, dayProgress, type PlannerState } from '../planner/engine'

export interface Goals { questionsPerWeek: number; studyHoursPerWeek: number }
export interface WeeklyReport {
  monday: string
  answered: number
  correct: number
  newQuestions: number
  studyPlannedMin: number
  studyDoneMin: number
  lessons: number
  recalls: number
  rxCases: number
  teachbacks: number
}

export function latestGoals(events: Event[]): Goals {
  let g: GoalsEvent | null = null
  for (const e of events) if (e.kind === 'goals' && (!g || e.at >= g.at)) g = e
  return { questionsPerWeek: g?.questionsPerWeek ?? 0, studyHoursPerWeek: g?.studyHoursPerWeek ?? 0 }
}

/** What got done in the Monday–Sunday week starting `monday` (local dates). */
export function weeklyReport(events: Event[], s: PlannerState, monday: string): WeeklyReport {
  const end = addDays(monday, 7)
  const day = (e: Event) => localDate(new Date(e.at))
  const inWeek = (e: Event) => { const d = day(e); return d >= monday && d < end }
  const seenBefore = new Set<string>()
  for (const e of events) if (e.kind === 'attempt' && day(e) < monday) seenBefore.add(e.qid)
  const r: WeeklyReport = { monday, answered: 0, correct: 0, newQuestions: 0, studyPlannedMin: 0, studyDoneMin: 0, lessons: 0, recalls: 0, rxCases: 0, teachbacks: 0 }
  const fresh = new Set<string>()
  const rx = new Set<string>()
  for (const e of events) {
    if (!inWeek(e)) continue
    if (e.kind === 'attempt') {
      r.answered++
      if ((e as AttemptEvent).correct) r.correct++
      if (!seenBefore.has(e.qid)) fresh.add(e.qid)
    } else if (e.kind === 'lessondone') r.lessons++
    else if (e.kind === 'recall') { if (e.itemId.startsWith('rx/')) rx.add(e.itemId); else r.recalls++ }
    else if (e.kind === 'teachback') r.teachbacks++
  }
  r.newQuestions = fresh.size
  r.rxCases = rx.size
  for (let i = 0; i < 7; i++) {
    const p = dayProgress(s, dayPlan(s, addDays(monday, i)))
    r.studyPlannedMin += p.studyPlanned
    r.studyDoneMin += p.studyDone
  }
  return r
}
