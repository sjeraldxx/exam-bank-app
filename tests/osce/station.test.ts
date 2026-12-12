import { expect, test } from 'vitest'
import { parseStation } from '../../src/osce/station'
import { fx } from '../helpers/fx'

test('parses a valid station', () => {
  const r = parseStation(fx('station-im.json'), 'osce/im/im-chest-pain-01.json')
  expect(r.errors).toEqual([])
  expect(r.station).toMatchObject({ id: 'im-chest-pain-01', ward: 'IM', minutes: 8, file: 'osce/im/im-chest-pain-01.json' })
  expect(r.station!.items.find((i) => i.id === 'onset')!.media).toEqual([])
})

test('rejects bad stations with clear reasons', () => {
  const base = JSON.parse(fx('station-im.json'))
  const bad = (patch: (s: any) => void) => {
    const s = structuredClone(base)
    patch(s)
    return parseStation(JSON.stringify(s), 'f').errors.join(' ')
  }
  expect(bad((s) => (s.ward = 'ER'))).toMatch(/ward/)
  expect(bad((s) => (s.items[2].id = 'onset'))).toMatch(/duplicate item id onset/i)
  expect(bad((s) => s.items.forEach((i: any) => (i.critical = false)))).toMatch(/critical/)
  expect(bad((s) => (s.items[1].triggers = []))).toMatch(/onset.*trigger/)
  expect(bad((s) => (s.items[1].response = ''))).toMatch(/onset.*response/)
  expect(parseStation('{not json', 'f').station).toBeNull()
})
