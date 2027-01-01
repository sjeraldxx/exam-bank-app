import { describe, expect, it } from 'vitest'
import { parseLesson } from '../../src/course/parse'
import { dueRecall, lessonProgress, nextLesson, recallSchedule } from '../../src/course/progress'
import type { Event } from '../../src/domain/types'
import { lessonJson } from '../helpers/course'

const L = (over: Record<string, unknown>) => parseLesson(JSON.stringify(lessonJson(over)), `${over.id}.json`).lesson!
const a = L({ id: 'a', unitOrder: 1, order: 2 })
const b = L({ id: 'b', unitOrder: 1, order: 1 })
const c = L({ id: 'c', unitOrder: 2, order: 1 })
let n = 0
const ev = (e: Record<string, unknown>, at: string): Event => ({ id: `e${n++}`, at, device: 'd', ...e }) as Event

describe('recall schedule', () => {
  const day = 86400000
  it('pushes a remembered item out and brings a forgotten one back tomorrow', () => {
    const t0 = '2027-01-04T12:00:00.000Z'
    const s = recallSchedule([ev({ kind: 'recall', itemId: 'a/i1', rating: 'good' }, t0), ev({ kind: 'recall', itemId: 'a/i2', rating: 'again' }, t0)])
    expect(s.get('a/i1')!.due.getTime() - Date.parse(t0)).toBeGreaterThan(day)
    expect(s.get('a/i2')!.due.getTime() - Date.parse(t0)).toBeLessThanOrEqual(day)
  })
  it('lists only items of lessons that are done and still present', () => {
    const t0 = '2027-01-04T12:00:00.000Z'
    const evs = [
      ev({ kind: 'lessondone', lessonId: 'a' }, t0),
      ev({ kind: 'recall', itemId: 'a/i1', rating: 'again' }, t0),
      ev({ kind: 'recall', itemId: 'b/i1', rating: 'again' }, t0),
      ev({ kind: 'recall', itemId: 'gone/i1', rating: 'again' }, t0),
    ]
    const due = dueRecall(recallSchedule(evs), new Date('2027-01-06T00:00:00Z'), [a, b], lessonProgress(evs).done)
    expect(due).toEqual(['a/i1', 'a/i2', 'a/i3', 'a/i4'])
  })
})

describe('lesson progress', () => {
  it('keeps the latest step and the finished lessons', () => {
    const evs = [
      ev({ kind: 'lessonstep', lessonId: 'a', step: 1 }, '2027-01-04T01:00:00Z'),
      ev({ kind: 'lessonstep', lessonId: 'a', step: 3 }, '2027-01-04T02:00:00Z'),
      ev({ kind: 'lessondone', lessonId: 'b' }, '2027-01-04T03:00:00Z'),
    ]
    const p = lessonProgress(evs)
    expect(p.step.get('a')).toBe(3)
    expect([...p.done]).toEqual(['b'])
  })
  it('picks the next lesson by unit, then order, skipping finished ones', () => {
    expect(nextLesson([c, a, b], new Set())?.id).toBe('b')
    expect(nextLesson([c, a, b], new Set(['b']))?.id).toBe('a')
    expect(nextLesson([c, a, b], new Set(['a', 'b', 'c']))).toBeNull()
  })
})

describe('ungraded items', () => {
  it('counts items of a finished lesson that were never graded as due', () => {
    const t0 = '2027-01-04T12:00:00.000Z'
    const evs = [ev({ kind: 'lessondone', lessonId: 'a' }, t0), ev({ kind: 'recall', itemId: 'a/i1', rating: 'good' }, t0)]
    const due = dueRecall(recallSchedule(evs), new Date('2027-01-04T13:00:00Z'), [a, b], lessonProgress(evs).done)
    expect(due).toEqual(['a/i2', 'a/i3', 'a/i4'])
  })
})
