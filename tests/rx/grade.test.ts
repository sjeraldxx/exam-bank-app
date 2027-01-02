import { expect, test } from 'vitest'
import { caseRating, dueRx, gradeChoose, gradeDose, parseAmount, rxSchedule } from '../../src/rx/grade'
import type { ChooseStep, DoseStep, RxCase } from '../../src/rx/types'

const dose: DoseStep = { type: 'dose', prompt: 'p', why: 'w', drug: 'amoxicillin', min: 450, max: 500, unit: 'mg', frequency: ['BID'], days: [5, 5] }
const choose: ChooseStep = { type: 'choose', prompt: 'p', why: 'w', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }], answer: ['a', 'c'] }

test('amounts read commas, spaces and decimals', () => {
  expect(parseAmount(' 1,000 ')).toBe(1000)
  expect(parseAmount('2.5')).toBe(2.5)
  expect(parseAmount('0,5')).toBe(0.5)
  expect(parseAmount('abc')).toBeNull()
  expect(parseAmount('')).toBeNull()
})
test('choose needs exactly the answer set', () => {
  expect(gradeChoose(choose, ['c', 'a'])).toBe(true)
  expect(gradeChoose(choose, ['a'])).toBe(false)
  expect(gradeChoose(choose, ['a', 'b', 'c'])).toBe(false)
})
test('dose checks amount range, unit, frequency and days', () => {
  expect(gradeDose(dose, { amount: '500', unit: 'mg', frequency: 'BID', days: '5' }).ok).toBe(true)
  const r = gradeDose(dose, { amount: '500', unit: 'mg', frequency: 'TID', days: '7' })
  expect(r).toEqual({ ok: false, parts: { dose: true, frequency: false, duration: false } })
  expect(gradeDose(dose, { amount: '0.5', unit: 'g', frequency: 'BID', days: '5' }).parts.dose).toBe(true)
  expect(gradeDose(dose, { amount: '500', unit: 'mL', frequency: 'BID', days: '5' }).parts.dose).toBe(false)
  expect(gradeDose({ ...dose, days: null }, { amount: '480', unit: 'mg', frequency: 'BID', days: '' }).ok).toBe(true)
})
test('misses set the rating', () => {
  expect([0, 1, 2, 5].map(caseRating)).toEqual(['good', 'hard', 'again', 'again'])
})
test('due cases: graded ones past due first, then never-done cases', () => {
  const mk = (id: string) => ({ id } as RxCase)
  const ev = (itemId: string, at: string, rating: 'again' | 'good') => ({ kind: 'recall', id: itemId + at, at, device: 'p', itemId, rating }) as any
  const sched = rxSchedule([ev('rx/a', '2026-12-01T00:00:00Z', 'again'), ev('rx/b', '2026-12-11T00:00:00Z', 'good'), ev('lesson/x', '2026-12-01T00:00:00Z', 'again')])
  expect(sched.has('lesson/x')).toBe(false)
  const due = dueRx(sched, new Date('2026-12-12T00:00:00Z'), [mk('a'), mk('b'), mk('c')])
  expect(due.map((c) => c.id)).toEqual(['a', 'c'])
})

test('options are shuffled with the given random source, keeping every option', async () => {
  const { shuffled } = await import('../../src/rx/grade')
  const seqRand = (() => { const xs = [0.9, 0.1, 0.5, 0.3]; let i = 0; return () => xs[i++ % xs.length] })()
  const out = shuffled(['a', 'b', 'c', 'd'], seqRand)
  expect([...out].sort()).toEqual(['a', 'b', 'c', 'd'])
  expect(out).not.toEqual(['a', 'b', 'c', 'd'])
})

test('offers every 4 weeks for long-acting injections', async () => {
  const { FREQUENCIES } = await import('../../src/rx/grade')
  expect(FREQUENCIES).toContain('every 4 weeks')
})
