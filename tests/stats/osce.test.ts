import { expect, test } from 'vitest'
import { osceSummary, redoList } from '../../src/stats/osce'
import type { OsceEvent, Station } from '../../src/domain/types'

const st = (id: string, ward: any): Station => ({ id, ward, type: 'history', commonness: 'common', title: id, minutes: 8, brief: '', patient: {} as any, items: [], fallback: '', expected: { assessment: [], plan: [] }, teaching: '', media: [], sources: '', verified: false, file: '' })
let n = 0
const ev = (stationId: string, ward: any, at: string, score: number, criticalMissed: string[] = []): OsceEvent =>
  ({ kind: 'osce', id: `o${++n}`, at, device: 'p', stationId, ward, type: 'history', mode: 'app', items: {}, score, criticalMissed, global: 3, secondsUsed: 100 })

const stations = [st('im-1', 'IM'), st('im-2', 'IM'), st('ob-1', 'OB')]

test('summary per ward uses the latest attempt of each station', () => {
  const s = osceSummary(stations, [ev('im-1', 'IM', '2026-12-01T00:00:00Z', 0.4, ['ecg']), ev('im-1', 'IM', '2026-12-05T00:00:00Z', 0.9)])
  expect(s.get('IM')).toMatchObject({ done: 1, total: 2, criticalMisses: 0 })
  expect(s.get('IM')!.avg).toBeCloseTo(0.9)
  expect(s.get('OB')).toMatchObject({ done: 0, total: 1 })
})

test('redo list: low score or critical miss, only after 3 days', () => {
  const evs = [ev('im-1', 'IM', '2026-12-10T00:00:00Z', 0.6), ev('im-2', 'IM', '2026-12-10T00:00:00Z', 0.95, ['aspirin']), ev('ob-1', 'OB', '2026-12-10T00:00:00Z', 0.95)]
  expect(redoList(stations, evs, new Date('2026-12-12T00:00:00Z'))).toEqual([])
  expect(redoList(stations, evs, new Date('2026-12-13T01:00:00Z')).map((s) => s.id)).toEqual(['im-1', 'im-2'])
})
