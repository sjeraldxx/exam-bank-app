import { expect, test } from 'vitest'
import { confusionPairs, topicStatuses } from '../../src/stats/coverage'
import { weakSpotExport } from '../../src/stats/summary'
import { att, q } from '../helpers/make'

const day = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString()
const now = new Date(2026, 11, 20, 12)
const topicQs = (topic: string, n: number) => Array.from({ length: n }, () => q({ topic }))

test('not started and in progress', () => {
  const a = topicQs('A', 2), b = topicQs('B', 2)
  const st = topicStatuses([...a, ...b], [att(a[0].id, day(19), true)], now)
  expect(st.get('A')!.status).toBe('in_progress')
  expect(st.get('A')).toMatchObject({ answered: 1, total: 2 })
  expect(st.get('B')!.status).toBe('not_started')
})

test('mastered needs 80% of questions correct on two separate days and 80% recent accuracy', () => {
  const qs = topicQs('M', 5)
  const twoDays = (ids: string[]) => ids.flatMap((id) => [att(id, day(10), true), att(id, day(12), true)])
  const four = twoDays(qs.slice(0, 4).map((x) => x.id))
  expect(topicStatuses(qs, four, now).get('M')!.status).toBe('mastered')
  const three = twoDays(qs.slice(0, 3).map((x) => x.id))
  expect(topicStatuses(qs, three, now).get('M')!.status).toBe('in_progress')
  const sameDay = qs.slice(0, 4).flatMap((x) => [att(x.id, day(10, 9), true), att(x.id, day(10, 15), true)])
  expect(topicStatuses(qs, sameDay, now).get('M')!.status).toBe('in_progress')
})

test('weak when recent accuracy is under 60% with at least 5 attempts', () => {
  const qs = topicQs('W', 5)
  const evs = qs.map((x, i) => att(x.id, day(1 + i), i < 2)) // 2/5 = 40%, all older than 14 days
  expect(topicStatuses(qs, evs, now).get('W')!.status).toBe('weak')
  expect(topicStatuses(qs, evs.slice(0, 4), now).get('W')!.status).toBe('in_progress') // only 4 attempts
})

test('three misses in 14 days makes a topic weak even at 70% accuracy', () => {
  const qs = topicQs('R', 10)
  const evs = qs.map((x, i) => att(x.id, day(10 + (i % 5)), i >= 3)) // 7/10 correct, 3 recent misses
  expect(topicStatuses(qs, evs, now).get('R')!.status).toBe('weak')
})

test('ignores attempts for unknown questions', () => {
  const qs = topicQs('X', 1)
  const st = topicStatuses(qs, [att('gone', day(19), false), att(qs[0].id, day(19), true)], now)
  expect(st.get('X')).toMatchObject({ answered: 1, status: 'in_progress' })
})

test('confusion pairs from contrast column and confused-with taps', () => {
  const a = q({ topic: 'Nephritic syndrome', contrast: 'Nephrotic syndrome' })
  const b = q({ topic: 'Nephrotic syndrome' })
  const evs = [att(a.id, day(1), false), att(b.id, day(2), false, 'sure', { confusedWith: 'Nephritic syndrome' }), att(a.id, day(3), true)]
  const pairs = confusionPairs([a, b], evs)
  expect(pairs).toEqual([{ a: 'Nephritic syndrome', b: 'Nephrotic syndrome', count: 2 }])
  const text = weakSpotExport(topicStatuses([a, b], evs, now), pairs)
  expect(text).toContain('Nephritic syndrome vs Nephrotic syndrome (×2)')
  expect(text).toContain('Exam Bank CSV v1')
})

test('lucky guesses do not count toward mastery', () => {
  const qs = topicQs('G', 5)
  const guesses = qs.flatMap((x) => [att(x.id, day(10), true, 'guessed'), att(x.id, day(12), true, 'guessed')])
  expect(topicStatuses(qs, guesses, now).get('G')!.status).not.toBe('mastered')
})
