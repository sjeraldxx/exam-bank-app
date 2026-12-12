import { fx } from '../helpers/fx'
import { expect, test } from 'vitest'
import { makeId, mergeQuestions, parseBank, serializeBank } from '../../src/csv/bank'

const strip = (qs: any[]) => qs.map(({ file, id, ...rest }) => rest)

test('parses valid example', () => {
  const r = parseBank(fx('valid.csv'), 'valid.csv', new Set())
  expect(r.errors).toEqual([])
  expect(r.questions).toHaveLength(3)
  for (const q of r.questions) expect(q.id).toMatch(/^ANAT-[a-z0-9]{6}$/)
  expect(r.assignedIds).toHaveLength(3)
  expect(r.questions[1].whyWrong.B).toMatch(/^supracondylar/)
  expect(r.questions[0].verified).toBe(false)
  expect(r.questions[0].shuffle).toBe(true)
  expect(r.questions[0].options.E).toBeUndefined()
})

test('parses messy real-world csv', () => {
  const clean = parseBank(fx('valid.csv'), 'x', new Set())
  const messy = parseBank(fx('messy.csv'), 'x', new Set())
  expect(messy.errors).toEqual([])
  expect(messy.questions).toHaveLength(4)
  expect(strip(messy.questions.slice(0, 3))).toEqual(strip(clean.questions))
  expect(messy.questions[3].stem).toContain('\n')
  expect(messy.questions[3].stem).toContain('Which electrolyte, most likely')
  expect(messy.questions[3].hook).toBe('“Loops lose calcium”')
})

test('rejects bad rows but keeps good ones', () => {
  const lines = fx('valid.csv').trim().split('\n')
  lines[1] = lines[1].replace(',B,"The long', ',F,"The long')
  const r = parseBank(lines.join('\n'), 'x', new Set())
  expect(r.questions).toHaveLength(2)
  expect(r.errors).toEqual([expect.objectContaining({ row: 2, column: 'answer' })])
})

test('missing header column is a file-level error', () => {
  const r = parseBank('id,subject,stem\n,ANAT,hi', 'x', new Set())
  expect(r.questions).toEqual([])
  expect(r.errors[0].row).toBe(0)
})

test('keeps given ids and avoids taken ids', () => {
  const id = makeId('PATH', new Set(), () => 0)
  expect(id).toBe('PATH-aaaaaa')
  const next = makeId('PATH', new Set([id]), () => 0)
  expect(next).not.toBe(id)
})

test('serialize round-trips', () => {
  const qs = parseBank(fx('messy.csv'), 'x', new Set()).questions
  const again = parseBank(serializeBank(qs), 'x', new Set()).questions
  expect(again.map(({ file, ...q }) => q)).toEqual(qs.map(({ file, ...q }) => q))
  expect(serializeBank(qs).split('\n')[0]).toBe(
    'id,subject,course,topic,bloom,stem,a,b,c,d,e,answer,explanation,why_wrong,hook,contrast,source,verified,shuffle,type,media',
  )
})

test('re-import is idempotent', () => {
  const qs = parseBank(fx('valid.csv'), 'x', new Set()).questions
  expect(mergeQuestions(qs, qs)).toMatchObject({ added: 0, updated: 0 })
  const changed = [{ ...qs[0], stem: 'new' }]
  const m = mergeQuestions(qs, changed)
  expect(m).toMatchObject({ added: 0, updated: 1 })
  expect(m.merged).toHaveLength(3)
})

test('ids for id-less rows are stable for the same subject and stem', () => {
  const a = parseBank(fx('valid.csv'), 'x', new Set(), Math.random, true).questions.map((q) => q.id)
  const b = parseBank(fx('valid.csv'), 'y', new Set(), Math.random, true).questions.map((q) => q.id)
  expect(a).toEqual(b)
  expect(new Set(a).size).toBe(3)
})

test('duplicates against the bank are found by id or near-identical stem', async () => {
  const { findDuplicates } = await import('../../src/csv/bank')
  const bank = parseBank(fx('valid.csv'), 'x', new Set()).questions
  const incoming = parseBank(fx('valid.csv').replace('The long thoracic nerve innervates which muscle?', 'the long  thoracic nerve innervates which muscle'), 'y', new Set()).questions
  const r = findDuplicates(bank, incoming)
  expect(r.fresh).toEqual([])
  expect(r.duplicates).toHaveLength(3)
})

test('stable ids are always six lowercase letters or digits', async () => {
  const { stableId } = await import('../../src/csv/bank')
  const taken = new Set<string>()
  for (let i = 0; i < 500; i++) {
    const id = stableId('PHARMA', `Question number ${i} about digoxin toxicity?`, taken)
    expect(id).toMatch(/^PHARMA-[a-z0-9]{6}$/)
    taken.add(id)
  }
})
