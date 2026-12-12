import { expect, test } from 'vitest'
import { SUBJECTS, localDate, weekStart } from '../../src/domain/config'

test('localDate uses device-local calendar day', () => {
  expect(localDate(new Date(2026, 11, 12, 23, 59))).toBe('2026-12-12')
})
test('weekStart returns the Monday of the week', () => {
  expect(weekStart('2026-12-13')).toBe('2026-12-07')
  expect(weekStart('2026-12-07')).toBe('2026-12-07')
})
test('twelve PLE subjects', () => {
  expect(Object.keys(SUBJECTS).length).toBe(12)
})
