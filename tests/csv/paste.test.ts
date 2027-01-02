import { expect, test } from 'vitest'
import { cleanPasted } from '../../src/csv/paste'

test('strips chat text and code fences around pasted CSV', () => {
  const t = 'Here are your questions:\n\n```csv\nid,subject,course\n,ANAT,x\n```\nLet me know!'
  expect(cleanPasted(t)).toBe('id,subject,course\n,ANAT,x\n')
})
test('leaves plain CSV alone', () => {
  expect(cleanPasted('id,subject\n,ANAT\n')).toBe('id,subject\n,ANAT\n')
})

import { parseWhyWrong } from '../../src/csv/bank'
test('grouped why-wrong lines apply to each letter', () => {
  expect(parseWhyWrong('B–D: all too short')).toEqual({ B: 'all too short', C: 'all too short', D: 'all too short' })
  expect(parseWhyWrong('B and C: wrong drug | D: too late')).toEqual({ B: 'wrong drug', C: 'wrong drug', D: 'too late' })
  expect(parseWhyWrong('C, D: no')).toEqual({ C: 'no', D: 'no' })
  expect(parseWhyWrong('B: single')).toEqual({ B: 'single' })
})
