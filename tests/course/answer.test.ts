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

it('never accepts the opposite structure or a different number', () => {
  expect(matches('direct', 'Indirect inguinal', ['indirect', 'indirect inguinal hernia'])).toBe(false)
  expect(matches('direct inguinal', 'Indirect inguinal', ['indirect'])).toBe(false)
  expect(matches('internal oblique muscle', 'External oblique', ['external oblique muscle'], ['Internal oblique', 'internal oblique muscle'])).toBe(false)
  expect(matches('internal oblique muscle', 'External oblique', ['external oblique muscle'])).toBe(false)
  expect(matches('L2', 'L1', [])).toBe(false)
  expect(matches('indirect', 'Indirect inguinal', ['indirect'])).toBe(true)
})

it('rejects an answer that is a near miss of a listed wrong answer', () => {
  expect(matches('femorl', 'Indirect inguinal', ['indirect'], ['femoral'])).toBe(false)
})

it('reads Roman numerals after type, grade, class or stage as numbers, so type I and type III never swap', () => {
  expect(normalize('Type III collagen')).toBe('type 3 collagen')
  expect(matches('type 3 collagen', 'Type III collagen', [])).toBe(true)
  expect(matches('type I collagen', 'Type III collagen', [])).toBe(false)
  expect(matches('type III collagen', 'Type I collagen', [])).toBe(false)
  expect(matches('grade 4', 'Grade IV', [])).toBe(true)
})

it('separates a number from the unit typed straight after it', () => {
  expect(matches('2mL/kg/%', '2 mL/kg/%', [])).toBe(true)
  expect(matches('0.5ml/kg/hr', '0.5 ml/kg/hr', [])).toBe(true)
  expect(matches('3ml/kg/%', '2 mL/kg/%', [])).toBe(false)
})

it('reads Greek letters as words, so alpha and beta receptors never swap', () => {
  expect(normalize('β1')).toBe('beta 1')
  expect(normalize('beta1')).toBe('beta 1')
  expect(matches('beta-1', 'β1', [])).toBe(true)
  expect(matches('α1', 'β1', [])).toBe(false)
  expect(matches('1', 'β1', [])).toBe(false)
  expect(matches('β1 and β2', 'β1 and β2', [])).toBe(true)
  expect(matches('α1 and α2', 'β1 and β2', [])).toBe(false)
  expect(matches('alpha 1', 'α1', [])).toBe(true)
})

it('treats hyphenated and spaced spellings as the same answer', () => {
  expect(matches('acid-fast', 'Acid fast stain', ['acid fast'])).toBe(true)
  expect(matches('acid fast', 'Acid-fast stain', ['acid-fast'])).toBe(true)
  expect(matches('heat stable toxin', 'Heat-stable toxin', [])).toBe(true)
  expect(matches('2HRZE-4HR', '2HRZE/4HR', [])).toBe(true)
  expect(matches('acid fast', 'Gram stain', [])).toBe(false)
})
