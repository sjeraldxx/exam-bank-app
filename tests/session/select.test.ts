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

const caseSet = (id: string, n: number) => Array.from({ length: n }, (_, i) => q({ case: id, type: 'case_q', stem: `${id} step ${i + 1}` }))

test('case set is delivered whole and in file order', () => {
  const set = caseSet('C1', 3)
  const r = selectQuestions(set, { kind: 'random' }, 2, ctx())
  expect(r.map((x) => x.stem)).toEqual(['C1 step 1', 'C1 step 2', 'C1 step 3'])
})

test('case set is never split by the requested count', () => {
  const set = caseSet('C2', 3)
  const singles = [q(), q(), q(), q()]
  for (const seed of [1, 2, 3, 4, 5]) {
    const r = selectQuestions([...singles.slice(0, 2), ...set, ...singles.slice(2)], { kind: 'random' }, 4, { ...ctx(), rand: seq(seed) })
    const idx = r.map((x) => set.indexOf(x)).filter((i) => i >= 0)
    expect(idx).toEqual([0, 1, 2])
    const first = r.indexOf(set[0])
    expect(r.slice(first, first + 3)).toEqual(set)
    expect(r.length).toBeGreaterThanOrEqual(4)
  }
})

test('a filter hitting one case question brings the whole case', () => {
  const set = caseSet('C3', 3).map((x, i) => ({ ...x, topic: i === 1 ? 'Target' : 'Other' }))
  expect(selectQuestions(set, { kind: 'filter', topics: ['Target'] }, 10, ctx())).toHaveLength(3)
})

test('skips questions whose media is missing', () => {
  const img = q({ type: 'image_mcq', media: ['media/im/x.jpg'] })
  const plain = q()
  const r = selectQuestions([img, plain], { kind: 'random' }, 10, { ...ctx(), hasMedia: () => false })
  expect(r).toEqual([plain])
})

test('question type filter: images and cases', () => {
  const img = q({ type: 'image_mcq', media: ['media/im/x.jpg'] })
  const set = caseSet('C4', 2)
  const bank = [img, q(), ...set]
  expect(selectQuestions(bank, { kind: 'filter', qtypes: ['image'] }, 10, ctx())).toEqual([img])
  expect(selectQuestions(bank, { kind: 'filter', qtypes: ['case'] }, 10, ctx())).toEqual(set)
})

test('orphan case id still plays', () => {
  const set = caseSet('NO-TEXT', 2)
  expect(selectQuestions(set, { kind: 'random' }, 5, ctx())).toEqual(set)
})

test('case questions come out in file row order even when the bank is in id order', () => {
  const set = [q({ case: 'R', type: 'case_q', stem: 's3', row: 4, id: 'A-1' }), q({ case: 'R', type: 'case_q', stem: 's1', row: 2, id: 'Z-9' }), q({ case: 'R', type: 'case_q', stem: 's2', row: 3, id: 'M-5' })]
  expect(selectQuestions(set, { kind: 'random' }, 5, ctx()).map((x) => x.stem)).toEqual(['s1', 's2', 's3'])
})

test('a missing image in one step skips the whole case, including the case text image', () => {
  const set = [q({ case: 'IMG', type: 'case_q', row: 2 }), q({ case: 'IMG', type: 'case_q', row: 3, media: ['media/im/ecg.jpg'] })]
  const plain = q()
  expect(selectQuestions([...set, plain], { kind: 'random' }, 5, { ...ctx(), hasMedia: () => false })).toEqual([plain])
  const set2 = [q({ case: 'CIMG', type: 'case_q', row: 2 })]
  expect(selectQuestions([...set2, plain], { kind: 'random' }, 5, { ...ctx(), hasMedia: () => false, caseMedia: (id) => (id === 'CIMG' ? ['media/im/x.jpg'] : []) })).toEqual([plain])
})

import { continueQuestions } from '../../src/session/select'

test('continue: due first, then weak topics, then the rest', () => {
  const due = [q(), q(), q()]
  const weak = Array.from({ length: 4 }, () => q({ topic: 'Renal' }))
  const others = Array.from({ length: 30 }, () => q({ topic: 'Other' }))
  const events = due.map((d) => att(d.id, '2026-12-01T00:00:00Z', false))
  const out = continueQuestions([...others, ...weak, ...due], 20, ctx(events, ['Renal']))
  expect(out).toHaveLength(20)
  expect(new Set(out.map((x) => x.id)).size).toBe(20)
  expect(new Set(out.slice(0, 3).map((x) => x.id))).toEqual(new Set(due.map((x) => x.id)))
  expect(out.slice(3, 7).every((x) => x.topic === 'Renal')).toBe(true)
})

test('continue: nothing due or weak still fills from the bank', () => {
  const bank = Array.from({ length: 12 }, () => q())
  expect(continueQuestions(bank, 20, ctx())).toHaveLength(12)
})

test('continue: never splits a case set', () => {
  const singles = Array.from({ length: 18 }, () => q())
  const cs = Array.from({ length: 4 }, (_, i) => q({ case: 'c1', row: i }))
  const out = continueQuestions([...singles, ...cs], 20, { ...ctx(), rand: () => 0.999 })
  const inCase = out.filter((x) => x.case === 'c1').length
  expect([0, 4]).toContain(inCase)
})

test('continue: empty bank', () => expect(continueQuestions([], 20, ctx())).toEqual([]))
