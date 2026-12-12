import { expect, test } from 'vitest'
import { eventFilePath, fromJsonl, mergeEvents, newId, toJsonl, verifiedOverlay } from '../../src/events/log'
import type { Event } from '../../src/domain/types'

const v = (id: string, at: string, verified: boolean): Event => ({ kind: 'verify', id, at, device: 'p', qid: 'q1', verified })

test('jsonl round-trips and skips malformed lines', () => {
  const evs = [v('1', '2026-12-01T00:00:00Z', true), v('2', '2026-12-02T00:00:00Z', false)]
  expect(fromJsonl(toJsonl(evs))).toEqual(evs)
  expect(fromJsonl(toJsonl(evs) + '{broken\n\n')).toEqual(evs)
})
test('merge is a time-sorted union by id', () => {
  const a = [v('2', '2026-12-02T00:00:00Z', true)]
  const b = [v('1', '2026-12-01T00:00:00Z', true)]
  expect(mergeEvents(a, b, a).map((e) => e.id)).toEqual(['1', '2'])
})
test('event file path is per device and month', () => {
  expect(eventFilePath('ipad', '2026-12-12T01:00:00Z')).toBe('history/ipad/2026-12.jsonl')
})
test('latest verify wins', () => {
  const o = verifiedOverlay([v('1', '2026-12-01T00:00:00Z', true), v('2', '2026-12-02T00:00:00Z', false)])
  expect(o.get('q1')).toBe(false)
})
test('newId is unique', () => {
  expect(newId()).not.toBe(newId())
})
