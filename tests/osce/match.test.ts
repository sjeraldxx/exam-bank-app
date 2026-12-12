import { expect, test } from 'vitest'
import { matchItem, normalize } from '../../src/osce/match'
import { parseStation } from '../../src/osce/station'
import { REVEALABLE } from '../../src/domain/types'
import { fx } from '../helpers/fx'

const st = parseStation(fx('station-im.json'), 'f').station!
const ask = (text: string, revealed = new Set<string>()) => matchItem(st, text, revealed, REVEALABLE)

test('normalize maps Bisaya and Tagalog words and strips endings', () => {
  expect(normalize('Asa ang sakit?')).toEqual(normalize('where ang pain'))
  expect(normalize('Kanus-a nagsugod?')).toEqual(normalize('when start'))
  expect(normalize('Does it hurt when breathing?')).toEqual(expect.arrayContaining(normalize('pain breathe')))
  expect(normalize('smoking')).toEqual(normalize('smoke'))
})

test('English, Bisaya and Tagalog questions reach the same item', () => {
  expect(ask('Where is the pain?').item?.id).toBe('location')
  expect(ask('Asa ang sakit?').item?.id).toBe('location')
  expect(ask('Saan masakit?').item?.id).toBe('location')
  expect(ask('When did it start?').item?.id).toBe('onset')
  expect(ask('Kanus-a nagsugod ang sakit?').item?.id).toBe('onset')
  expect(ask('Do you smoke?').item?.id).toBe('smoking')
  expect(ask('Any high blood pressure?').item?.id).toBe('htn')
  expect(ask('How long have you been smoking?').item?.id).toBe('smoking')
})

test('nonsense matches nothing', () => {
  expect(ask('What is your favourite basketball team?').item).toBeNull()
})

test('asking again repeats the same answer', () => {
  const first = ask('When did it start?')
  const again = ask('Since when?', new Set([first.item!.id]))
  expect(again).toMatchObject({ repeat: true })
  expect(again.item?.id).toBe('onset')
})

test('sections limit what can be revealed', () => {
  expect(matchItem(st, 'Do you smoke?', new Set(), ['pe']).item).toBeNull()
})

test('plural -ies matches the singular -y', () => {
  expect(normalize('Any allergies?')).toEqual(normalize('any allergy'))
  expect(normalize('babies')).toEqual(normalize('baby'))
})

test('-ated and -ation share a root with the base word', () => {
  expect(normalize('vaccinated')).toEqual(normalize('vaccine'))
  expect(normalize('vaccination')).toEqual(normalize('vaccine'))
})

test('on equal word counts, the rarer, more specific word wins over file order', () => {
  const tiny: any = {
    ...st,
    items: [
      { id: 'when', section: 'history', label: 'when', critical: false, triggers: ['last', 'how long'], response: 'two hours ago', media: [] },
      { id: 'tetanus', section: 'history', label: 'tetanus', critical: false, triggers: ['tetanus'], response: 'grade 1', media: [] },
      { id: 'other', section: 'history', label: 'other', critical: false, triggers: ['last meal'], response: 'x', media: [] },
    ],
  }
  expect(matchItem(tiny, 'When was her last tetanus shot?', new Set(), REVEALABLE).item?.id).toBe('tetanus')
})
