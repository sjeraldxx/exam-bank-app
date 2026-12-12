import { expect, test } from 'vitest'
import { summarize } from '../../src/stats/summary'
import type { Event } from '../../src/domain/types'
import { att, q } from '../helpers/make'

const t = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString()
const checkin = (d: number, dayType: 'lockin' | 'light', goal?: any): Event =>
  ({ kind: 'checkin', id: `c${d}`, at: t(d, 7), device: 'p', date: `2026-12-${String(d).padStart(2, '0')}`, dayType, goal })

test('week range is Monday to Sunday', () => {
  const s = summarize([], 'week', '2026-12-13')
  expect(s).toMatchObject({ from: '2026-12-07', to: '2026-12-13' })
  expect(s.days).toHaveLength(7)
})

test('month and year ranges', () => {
  expect(summarize([], 'month', '2026-02-10')).toMatchObject({ from: '2026-02-01', to: '2026-02-28' })
  expect(summarize([], 'year', '2026-12-12')).toMatchObject({ from: '2026-01-01', to: '2026-12-31' })
})

test('lock-in count goal kept and missed, light day not counted as lock-in', () => {
  const evs: Event[] = [
    checkin(8, 'lockin', { kind: 'count', n: 10 }),
    ...Array.from({ length: 12 }, (_, i) => att(`q${i}`, t(8, 9 + (i % 5)), i % 2 === 0)),
    checkin(9, 'lockin', { kind: 'count', n: 10 }),
    att('q1', t(9), true),
    checkin(10, 'light'),
    att('q2', t(10), true, 'sure', { wasDue: true }),
    { kind: 'session', id: 's1', at: t(8, 12), device: 'p', sessionId: 'x', status: 'finished', fixed: true, size: 12 },
    { kind: 'session', id: 's2', at: t(9, 12), device: 'p', sessionId: 'y', status: 'abandoned', fixed: true, size: 20 },
  ]
  const s = summarize(evs, 'week', '2026-12-13')
  expect(s.days.find((d) => d.date === '2026-12-08')).toMatchObject({ dayType: 'lockin', done: 12, kept: true })
  expect(s.days.find((d) => d.date === '2026-12-09')).toMatchObject({ done: 1, kept: false })
  expect(s.days.find((d) => d.date === '2026-12-10')).toMatchObject({ dayType: 'light', done: 1 })
  expect(s).toMatchObject({ questions: 14, lockinDays: 2, lockinKept: 1, goalTotal: 20, fixedFinished: 1, fixedAbandoned: 1, reviewsCleared: 1 })
  expect(s.accuracy).toBeCloseTo(8 / 14)
})

test('topics goal is kept when every question in those topics has been attempted', () => {
  const a = q({ topic: 'Renal' }), b = q({ topic: 'Renal' })
  const evs: Event[] = [checkin(8, 'lockin', { kind: 'topics', topics: ['Renal'] }), att(a.id, t(7), true), att(b.id, t(8), false)]
  expect(summarize(evs, 'week', '2026-12-08', [a, b]).days.find((d) => d.date === '2026-12-08')!.kept).toBe(true)
  const only = evs.slice(0, 2)
  expect(summarize(only, 'week', '2026-12-08', [a, b]).days.find((d) => d.date === '2026-12-08')!.kept).toBe(false)
})

test('clear-due goal is kept when nothing is due at end of day', () => {
  const evs: Event[] = [checkin(9, 'lockin', { kind: 'clearDue' }), att('q1', t(9), true)]
  expect(summarize(evs, 'week', '2026-12-09').days.find((d) => d.date === '2026-12-09')!.kept).toBe(true)
  const missed: Event[] = [checkin(9, 'lockin', { kind: 'clearDue' }), att('q1', t(1), false)]
  expect(summarize(missed, 'week', '2026-12-09').days.find((d) => d.date === '2026-12-09')!.kept).toBe(false)
})

test('accuracy counts guessed answers as misses', () => {
  const evs: Event[] = [att('a', t(8), true, 'sure'), att('b', t(8), true, 'guessed')]
  expect(summarize(evs, 'week', '2026-12-08').accuracy).toBeCloseTo(0.5)
})

test('an OSCE goal is kept by finishing that many stations that day', () => {
  const osce = (id: string, d: number): Event => ({ kind: 'osce', id, at: t(d), device: 'p', stationId: 's', ward: 'IM', type: 'history', mode: 'app', items: {}, score: 1, criticalMissed: [], global: 4, secondsUsed: 1 })
  const evs: Event[] = [checkin(8, 'lockin', { kind: 'osce', n: 2 }), osce('o1', 8), osce('o2', 8), checkin(9, 'lockin', { kind: 'osce', n: 2 }), osce('o3', 9)]
  const s = summarize(evs, 'week', '2026-12-08')
  expect(s.days.find((d) => d.date === '2026-12-08')!.kept).toBe(true)
  expect(s.days.find((d) => d.date === '2026-12-09')!.kept).toBe(false)
})
