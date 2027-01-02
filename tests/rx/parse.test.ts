import { expect, test } from 'vitest'
import { checkRxCase, parseDrug, parseRxCase } from '../../src/rx/parse'
import { caseJson, drugJson } from '../helpers/rx'

test('a valid case parses with its steps', () => {
  const r = parseRxCase(caseJson(), 'rx/cases/p.json')
  expect(r.errors).toEqual([])
  expect(r.rxCase!.steps).toHaveLength(3)
  expect(r.rxCase!.file).toBe('rx/cases/p.json')
})
test('a choose answer that is not an option is rejected', () => {
  const j = JSON.parse(caseJson()); j.steps[0].answer = ['z']
  expect(parseRxCase(JSON.stringify(j), 'x').errors.join()).toMatch(/answer/)
})
test('a dose step with min above max is rejected', () => {
  const j = JSON.parse(caseJson()); j.steps[1].min = 900
  expect(parseRxCase(JSON.stringify(j), 'x').errors.join()).toMatch(/min/)
})
test('a case with no steps is rejected', () => {
  expect(parseRxCase(caseJson({ steps: [] }), 'x').rxCase).toBeUndefined()
})
test('unknown drug ids are reported', () => {
  const c = parseRxCase(caseJson(), 'x').rxCase!
  expect(checkRxCase(c, new Set(['amoxicillin']))).toEqual([])
  expect(checkRxCase(c, new Set())).toEqual(expect.arrayContaining([expect.stringMatching(/amoxicillin/)]))
})
test('drug cards parse and need a mechanism', () => {
  expect(parseDrug(drugJson(), 'rx/drugs/a.json').drug!.name).toBe('Amoxicillin')
  expect(parseDrug(drugJson({ moa: '' }), 'x').drug).toBeUndefined()
})

test('dose units and frequencies must be ones the form offers', () => {
  const j = JSON.parse(caseJson()); j.steps[1].unit = 'mg/kg'
  expect(parseRxCase(JSON.stringify(j), 'x').errors.join()).toMatch(/unit/)
  const k = JSON.parse(caseJson()); k.steps[1].frequency = ['q8h']
  expect(parseRxCase(JSON.stringify(k), 'x').errors.join()).toMatch(/frequency/)
})
