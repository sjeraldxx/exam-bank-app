import { Rating } from 'ts-fsrs'
import { expect, test } from 'vitest'
import { buildSchedule, dueIds, toRating } from '../../src/srs/scheduler'
import { mergeEvents } from '../../src/events/log'
import { att } from '../helpers/make'

test('rating map follows the spec', () => {
  expect(toRating(false, 'sure')).toBe(Rating.Again)
  expect(toRating(true, 'guessed')).toBe(Rating.Again)
  expect(toRating(true, 'unsure')).toBe(Rating.Hard)
  expect(toRating(true, 'sure')).toBe(Rating.Good)
})

test('missed item is due by the next day, not later', () => {
  const t = '2026-12-12T02:00:00.000Z'
  const s = buildSchedule([att('q1', t, false)])
  const due = s.get('q1')!.due.getTime()
  expect(due).toBeLessThanOrEqual(new Date(t).getTime() + 86400000)
  expect(due).toBeGreaterThan(new Date(t).getTime() + 3600000)
  expect(s.get('q1')!.lapses + s.get('q1')!.reps).toBeGreaterThan(0)
})

test('correct sure answer is scheduled further out than a miss', () => {
  const t = '2026-12-12T02:00:00.000Z'
  const s = buildSchedule([att('ok', t, true, 'sure'), att('bad', t, false)])
  expect(s.get('ok')!.due.getTime()).toBeGreaterThan(s.get('bad')!.due.getTime())
})

test('two devices same month merge gives the same schedule in any order', () => {
  const a = [att('q1', '2026-12-01T01:00:00Z', true, 'sure', { device: 'phone' }), att('q1', '2026-12-05T01:00:00Z', false, 'sure', { device: 'phone' })]
  const b = [att('q1', '2026-12-03T01:00:00Z', true, 'unsure', { device: 'ipad' })]
  const s1 = buildSchedule(mergeEvents(a, b))
  const s2 = buildSchedule(mergeEvents(b, a))
  const s3 = buildSchedule([...b, ...a]) // unsorted input
  expect(s1.get('q1')).toEqual(s2.get('q1'))
  expect(s3.get('q1')).toEqual(s1.get('q1'))
  expect(s1.get('q1')!.reps).toBe(3)
})

test('dueIds lists only items due at or before now', () => {
  const s = buildSchedule([att('q1', '2026-12-01T00:00:00Z', false), att('q2', '2026-12-01T00:00:00Z', true)])
  expect(dueIds(s, new Date('2026-12-02T12:00:00Z'))).toEqual(['q1'])
})
