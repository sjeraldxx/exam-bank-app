import { expect, it } from 'vitest'
import { myReports, parseFixes } from '../../src/review/reports'

it('reads the fixes file and ignores a broken one', () => {
  expect(parseFixes('{"f1":{"note":"Answer key corrected","at":"2027-01-02"}}')).toEqual({ f1: { note: 'Answer key corrected', at: '2027-01-02' } })
  expect(parseFixes('{nope')).toEqual({})
  expect(parseFixes('[1,2]')).toEqual({})
  expect(parseFixes('{"f1":"x","f2":{"note":"ok","at":"2027-01-02"}}')).toEqual({ f2: { note: 'ok', at: '2027-01-02' } })
})

it('lists your reports newest first, with the fix when there is one', () => {
  const bank = [{ id: 'q1', topic: 'Heart' }] as any
  const ev = [
    { kind: 'flag', id: 'f1', at: '2027-01-01T01:00:00.000Z', device: 'p', qid: 'q1', note: 'B is also right' },
    { kind: 'flag', id: 'f2', at: '2027-01-02T01:00:00.000Z', device: 'p', qid: 'gone', note: 'Typo' },
    { kind: 'attempt', id: 'a', at: '2027-01-02T01:00:00.000Z' },
  ] as any
  const r = myReports(ev, { f1: { note: 'Key fixed', at: '2027-01-03' } }, bank)
  expect(r.map((x) => x.flag.id)).toEqual(['f2', 'f1'])
  expect(r[1].fix).toEqual({ note: 'Key fixed', at: '2027-01-03' })
  expect(r[1].q?.topic).toBe('Heart')
  expect(r[0].q).toBeUndefined()
})
