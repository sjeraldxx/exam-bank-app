import { expect, test } from 'vitest'
import { parseCases, parseCredits } from '../../src/csv/cases'

test('parses cases', () => {
  const r = parseCases('case,title,text,media\nCASE-acs-1,Chest pain at the market,"A 58-year-old vendor has heavy chest pain.",\nCASE-dka-1,Vomiting teen,"A 15-year-old with type 1 diabetes vomits.",media/im/a.jpg|media/im/b.jpg\n', 'cases/im.csv')
  expect(r.errors).toEqual([])
  expect(r.cases).toHaveLength(2)
  expect(r.cases[1]).toMatchObject({ id: 'CASE-dka-1', title: 'Vomiting teen', media: ['media/im/a.jpg', 'media/im/b.jpg'], file: 'cases/im.csv' })
})

test('case without text or duplicated id is an error', () => {
  const r = parseCases('case,title,text,media\nC1,T,,\nC2,T,ok,\nC2,T,again,\n', 'f')
  expect(r.cases.map((c) => c.id)).toEqual(['C2'])
  expect(r.errors.map((e) => e.column)).toEqual(['text', 'case'])
})

test('credits accept open licenses and reject non-commercial ones', () => {
  const text = 'file,title,author,license,license_url,source_url,retrieved\n' +
    'media/im/a.jpg,Inferior STEMI,Dr X,CC BY-SA 4.0,https://creativecommons.org/licenses/by-sa/4.0,https://commons.wikimedia.org/wiki/File:A.jpg,2026-12-12\n' +
    'media/im/b.jpg,Normal CXR,Dr Y,CC BY-NC 4.0,https://x,https://y,2026-12-12\n' +
    'media/im/c.jpg,Old atlas,Unknown,Public domain,,https://z,2026-12-12\n'
  const r = parseCredits(text)
  expect([...r.credits.keys()]).toEqual(['media/im/a.jpg', 'media/im/c.jpg'])
  expect(r.credits.get('media/im/a.jpg')).toMatchObject({ author: 'Dr X', license: 'CC BY-SA 4.0', sourceUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' })
  expect(r.errors).toEqual([expect.objectContaining({ row: 3, column: 'license' })])
})
