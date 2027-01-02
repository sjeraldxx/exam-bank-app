import { expect, test } from 'vitest'
import { cleanPasted } from '../../src/csv/paste'

test('strips chat text and code fences around pasted CSV', () => {
  const t = 'Here are your questions:\n\n```csv\nid,subject,course\n,ANAT,x\n```\nLet me know!'
  expect(cleanPasted(t)).toBe('id,subject,course\n,ANAT,x\n')
})
test('leaves plain CSV alone', () => {
  expect(cleanPasted('id,subject\n,ANAT\n')).toBe('id,subject\n,ANAT\n')
})
