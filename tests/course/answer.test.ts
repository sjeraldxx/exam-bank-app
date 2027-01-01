import { expect, it } from 'vitest'
import { matches, normalize } from '../../src/course/answer'

it('normalizes case, punctuation, hyphens and common abbreviations', () => {
  expect(normalize('Ilio-inguinal  N.')).toBe('ilioinguinal nerve')
  expect(normalize('Inferior epigastric a.')).toBe('inferior epigastric artery')
  expect(normalize('Lacunar lig.')).toBe('lacunar ligament')
})

it('accepts abbreviations, hyphens and aliases', () => {
  expect(matches('ilioinguinal n.', 'Ilioinguinal nerve', [])).toBe(true)
  expect(matches('Ilio-inguinal nerve', 'Ilioinguinal nerve', [])).toBe(true)
  expect(matches('ASIS', 'Anterior superior iliac spine', ['ASIS'])).toBe(true)
})

it('forgives small typos by length', () => {
  expect(matches('ilioinguinal nerv', 'Ilioinguinal nerve', [])).toBe(true)
  expect(matches('ilionguinl nerve', 'Ilioinguinal nerve', [])).toBe(true)
  expect(matches('skim', 'Skin', [])).toBe(true)
  expect(matches('sk', 'Skin', [])).toBe(false)
  expect(matches('scalp', 'Skin', [])).toBe(false)
})

it('does not accept a different structure with a similar name', () => {
  expect(matches('iliohypogastric nerve', 'Ilioinguinal nerve', [], ['Iliohypogastric nerve'])).toBe(false)
  expect(matches('iliohypogastric nerve', 'Ilioinguinal nerve', [])).toBe(false)
})

it('rejects empty answers', () => {
  expect(matches('', 'Skin', [])).toBe(false)
  expect(matches('   ', 'Skin', [])).toBe(false)
})
