import { expect, test } from 'vitest'
import { convertLegacy, detectKind } from '../../src/csv/legacy'
import { fx } from '../helpers/fx'

const defaults = { subject: 'ANAT' as const, bloom: 'remember' as const }

test('detects each format', () => {
  expect(detectKind(fx('plexus.csv'))).toBe('plexus-csv')
  expect(detectKind(fx('plexus-transfer.json'))).toBe('plexus-json')
  expect(detectKind(fx('black-transfer.json'))).toBe('black-json')
  expect(detectKind(fx('valid.csv'))).toBe('v1')
  expect(detectKind('hello')).toBe('unknown')
})

test('converts plexus csv', () => {
  const r = convertLegacy(fx('plexus.csv'), 'plexus-csv', defaults, 'plexus.csv')
  expect(r.errors).toEqual([])
  expect(r.questions.map((q) => q.answer)).toEqual(['B', 'B', 'C'])
  expect(r.questions[0].topic).toBe('Upper limb')
  expect(r.questions[0].subject).toBe('ANAT')
  expect(r.questions[0].verified).toBe(false)
})

test('plexus correct column accepts number or option text', () => {
  const base = 'question,option_a,option_b,option_c,option_d,correct,rationale,coverage\n'
  const num = convertLegacy(base + 'Q?,w,x,y,z,2,r,T', 'plexus-csv', defaults, 'f').questions[0]
  const txt = convertLegacy(base + 'Q?,w,Serratus anterior,y,z,Serratus anterior,r,T', 'plexus-csv', defaults, 'f').questions[0]
  expect(num.answer).toBe('B')
  expect(txt.answer).toBe('B')
})

test('plexus transfer skips sample items and keeps course name', () => {
  const r = convertLegacy(fx('plexus-transfer.json'), 'plexus-json', { ...defaults, subject: 'PATH' }, 'p.json')
  expect(r.questions).toHaveLength(1)
  expect(r.questions[0]).toMatchObject({ course: 'Pathology 2', topic: 'Inflammation', answer: 'A', subject: 'PATH' })
})

test('black transfer maps subjects', () => {
  const r = convertLegacy(fx('black-transfer.json'), 'black-json', defaults, 'b.json')
  expect(r.questions[0]).toMatchObject({ subject: 'PEDIA', answer: 'B', topic: 'Pediatrics & Nutrition' })
  expect(r.questions[1].subject).toBe('ANAT')
  expect(r.questions[1].explanation).not.toBe('')
})
