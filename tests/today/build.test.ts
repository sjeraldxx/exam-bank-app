import { describe, expect, it } from 'vitest'
import { buildToday, lineDone, todayCounts, type TodayCounts } from '../../src/today/build'

const zero: TodayCounts = { reviews: 0, recall: 0, new: 0, lessonsDone: [] }

describe('buildToday', () => {
  it('fills 20 minutes with due reviews first', () => {
    expect(buildToday({ minutes: 20, due: 30, recallDue: 5, newLeft: 40 })).toEqual([{ kind: 'reviews', target: 20, minutes: 20 }])
  })
  it('goes reviews, then course recall, then new questions', () => {
    expect(buildToday({ minutes: 45, due: 10, recallDue: 8, newLeft: 40 })).toEqual([
      { kind: 'reviews', target: 10, minutes: 10 },
      { kind: 'recall', target: 8, minutes: 4 },
      { kind: 'new', target: 31, minutes: 31 },
    ])
  })
  it('adds the next lesson only when it fits', () => {
    const lesson = { id: 'l1', title: 'Scalp', minutes: 12 }
    expect(buildToday({ minutes: 90, due: 0, recallDue: 0, newLeft: 20, lesson }).at(-1)).toEqual({ kind: 'lesson', target: 1, minutes: 12, lessonId: 'l1', title: 'Scalp' })
    expect(buildToday({ minutes: 20, due: 0, recallDue: 0, newLeft: 15, lesson }).some((l) => l.kind === 'lesson')).toBe(false)
  })
  it('leaves out lines with nothing to do', () => {
    expect(buildToday({ minutes: 45, due: 0, recallDue: 0, newLeft: 0 })).toEqual([])
  })
})

describe('lineDone', () => {
  it('counts only what was done after the list was made', () => {
    const line = { kind: 'reviews' as const, target: 10, minutes: 10 }
    expect(lineDone(line, { ...zero, reviews: 5 }, { ...zero, reviews: 14 })).toBe(false)
    expect(lineDone(line, { ...zero, reviews: 5 }, { ...zero, reviews: 15 })).toBe(true)
  })
  it('marks a lesson done when it was finished today', () => {
    const line = { kind: 'lesson' as const, target: 1, minutes: 12, lessonId: 'l1', title: 'x' }
    expect(lineDone(line, zero, zero)).toBe(false)
    expect(lineDone(line, zero, { ...zero, lessonsDone: ['l1'] })).toBe(true)
  })
})

describe('todayCounts', () => {
  it('counts due reviews, course recall, first-ever questions and lessons finished today', () => {
    const at = (d: string) => `${d}T03:00:00.000Z`
    const ev: any[] = [
      { kind: 'attempt', qid: 'a', at: at('2027-01-01'), wasDue: false },
      { kind: 'attempt', qid: 'a', at: at('2027-01-02'), wasDue: true },
      { kind: 'attempt', qid: 'b', at: at('2027-01-02'), wasDue: false },
      { kind: 'recall', itemId: 'x', at: at('2027-01-02') },
      { kind: 'recall', itemId: 'y', at: at('2027-01-01') },
      { kind: 'recall', itemId: 'rx/case-1', at: at('2027-01-02') },
      { kind: 'lessondone', lessonId: 'l1', at: at('2027-01-02') },
    ]
    expect(todayCounts(ev, '2027-01-02')).toEqual({ reviews: 1, recall: 1, new: 1, lessonsDone: ['l1'] })
  })
})
