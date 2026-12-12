import { expect, test } from 'vitest'
import { displayOrder, selectQuestions } from '../../src/session/select'
import { buildSchedule } from '../../src/srs/scheduler'
import { att, q, seq } from '../helpers/make'

const now = new Date('2026-12-12T00:00:00Z')
const ctx = (events = [] as any[], weak: string[] = []) => ({ schedule: buildSchedule(events), weakTopics: new Set(weak), now, rand: seq(3) })

test('empty pool returns nothing', () => {
  const bank = [q({ subject: 'ANAT' })]
  expect(selectQuestions(bank, { kind: 'filter', subjects: ['PATH'] }, 10, ctx())).toEqual([])
})

test('caps to pool size', () => {
  const bank = Array.from({ length: 7 }, () => q())
  expect(selectQuestions(bank, { kind: 'random' }, 50, ctx())).toHaveLength(7)
})

test('filters combine subject, topic and bloom band', () => {
  const hit = q({ subject: 'PATH', topic: 'Inflammation', bloom: 'apply' })
  const bank = [hit, q({ subject: 'PATH', topic: 'Inflammation', bloom: 'remember' }), q({ subject: 'PATH', topic: 'Neoplasia', bloom: 'apply' })]
  expect(selectQuestions(bank, { kind: 'filter', subjects: ['PATH'], topics: ['Inflammation'], bloom: 'higher' }, 10, ctx())).toEqual([hit])
})

test('due scope returns overdue items oldest first', () => {
  const a = q(), b = q(), c = q()
  const events = [att(b.id, '2026-12-01T00:00:00Z', false), att(a.id, '2026-12-05T00:00:00Z', false), att(c.id, '2026-12-11T23:00:00Z', true)]
  expect(selectQuestions([a, b, c], { kind: 'due' }, 10, ctx(events)).map((x) => x.id)).toEqual([b.id, a.id])
})

test('random puts overdue first, then never seen', () => {
  const seen = q(), fresh = q(), due = q()
  const events = [att(seen.id, '2026-12-11T00:00:00Z', true), att(due.id, '2026-12-01T00:00:00Z', false)]
  expect(selectQuestions([seen, fresh, due], { kind: 'random' }, 2, ctx(events)).map((x) => x.id)).toEqual([due.id, fresh.id])
})

test('weak and unverified scopes', () => {
  const w = q({ topic: 'Renal' }), v = q({ verified: true })
  expect(selectQuestions([w, v], { kind: 'weak' }, 5, ctx([], ['Renal']))).toEqual([w])
  expect(selectQuestions([w, v], { kind: 'unverified' }, 5, ctx())).toEqual([w])
})

test('displayOrder respects shuffle flag', () => {
  expect(displayOrder(q({ shuffle: false }), seq(1))).toEqual(['A', 'B', 'C', 'D'])
  const five = displayOrder(q({ options: { A: '1', B: '2', C: '3', D: '4', E: '5' } }), seq(9))
  expect([...five].sort()).toEqual(['A', 'B', 'C', 'D', 'E'])
})
