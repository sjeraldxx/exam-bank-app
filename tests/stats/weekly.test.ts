import { describe, expect, it } from 'vitest'
import { plannerState } from '../../src/planner/engine'
import { latestGoals, weeklyReport } from '../../src/stats/weekly'
import type { Event } from '../../src/domain/types'

let n = 0
const ev = (at: string, e: Record<string, unknown>): Event => ({ id: `e${n++}`, at, device: 'd', ...e }) as Event
const att = (at: string, qid: string, correct: boolean) => ev(at, { kind: 'attempt', sessionId: 's', qid, chosen: 'A', correct, confidence: 'sure', ms: 1, mode: 'tutor', wasDue: false })

describe('weeklyReport', () => {
  // Local times: tests run in the machine's zone, so use midday stamps well inside each day.
  const events: Event[] = [
    att('2027-01-01T12:00:00', 'q0', true), // previous week
    att('2027-01-04T12:00:00', 'q0', false),
    att('2027-01-05T12:00:00', 'q1', true),
    att('2027-01-06T12:00:00', 'q1', true),
    att('2027-01-11T12:00:00', 'q2', true), // next week
    ev('2027-01-05T13:00:00', { kind: 'lessondone', lessonId: 'L1' }),
    ev('2027-01-05T13:00:00', { kind: 'recall', itemId: 'L1/a', rating: 'good' }),
    ev('2027-01-05T13:00:00', { kind: 'recall', itemId: 'rx/cap', rating: 'hard' }),
    ev('2027-01-06T13:00:00', { kind: 'teachback', qid: 'q1', text: 'because' }),
  ]
  const r = weeklyReport(events, plannerState(events), '2027-01-04')

  it('counts answers, accuracy and first-time questions inside Monday–Sunday', () => {
    expect(r.answered).toBe(3)
    expect(r.correct).toBe(2)
    expect(r.newQuestions).toBe(1)
  })
  it('separates course recall from Prescribe cases', () => {
    expect(r.lessons).toBe(1)
    expect(r.recalls).toBe(1)
    expect(r.rxCases).toBe(1)
    expect(r.teachbacks).toBe(1)
  })
  it('reports planned study minutes from the planner', () => {
    expect(r.studyPlannedMin).toBeGreaterThan(0)
    expect(r.studyDoneMin).toBe(0)
  })
  it('uses the latest goals, none by default', () => {
    expect(latestGoals([])).toEqual({ questionsPerWeek: 0, studyHoursPerWeek: 0 })
    const g = [ev('2027-01-01T00:00:00Z', { kind: 'goals', questionsPerWeek: 100, studyHoursPerWeek: 10 }), ev('2027-01-02T00:00:00Z', { kind: 'goals', questionsPerWeek: 150, studyHoursPerWeek: 12 })]
    expect(latestGoals(g)).toEqual({ questionsPerWeek: 150, studyHoursPerWeek: 12 })
  })
})

describe('weeklyReport Prescribe count', () => {
  it('counts each case once however often it is redone', () => {
    const e = (id: string) => ({ id, at: '2027-01-05T12:00:00', device: 'd', kind: 'recall', itemId: 'rx/cap', rating: 'good' }) as Event
    expect(weeklyReport([e('a'), e('b'), e('c')], plannerState([]), '2027-01-04').rxCases).toBe(1)
  })
})
