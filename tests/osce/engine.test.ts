import { expect, test } from 'vitest'
import { ask, finishStation, lockEncounter, remaining, selfTick, startStation } from '../../src/osce/engine'
import { claudePrompt, claudeScoreEvent } from '../../src/osce/claude'
import { parseStation } from '../../src/osce/station'
import { fx } from '../helpers/fx'

const st = parseStation(fx('station-im.json'), 'osce/im/x.json').station!
const T0 = Date.UTC(2026, 11, 12, 2)

test('matched questions reveal scripted answers and are ticked automatically', () => {
  let s = startStation(st, T0, 'app')
  const r1 = ask(s, st, 'When did it start?', T0 + 5000)
  expect(r1.reply).toMatch(/two hours ago/)
  s = r1.state
  const r2 = ask(s, st, 'What team do you like?', T0 + 9000)
  expect(r2.reply).toBe(st.fallback)
  expect(r2.state.revealed).toEqual(['onset'])
  expect(r2.state.log.map((l) => l.who)).toEqual(['patient', 'you', 'patient', 'you', 'patient'])
})

test('the encounter locks when time runs out', () => {
  const s = startStation(st, T0, 'app')
  expect(remaining(s, st, T0 + 60_000)).toBe(7 * 60)
  const late = ask(s, st, 'Do you smoke?', T0 + 8 * 60_000 + 1)
  expect(late.reply).toBe('Time is up — finish your write-up.')
  expect(late.state.locked).toBe(true)
  expect(late.state.revealed).toEqual([])
})

test('finishing scores auto, self-ticked and missed items with critical misses listed', () => {
  let s = startStation(st, T0, 'app')
  for (const q of ['When did it start?', 'Where is the pain?', 'Does it spread anywhere?', 'Are you sweating?', 'Any shortness of breath?', 'Do you have high blood pressure?', 'Any diabetes?', 'Do you smoke?'])
    s = ask(s, st, q, T0 + 10_000).state
  s = lockEncounter(s)
  for (const id of ['assessment', 'ecg', 'aspirin', 'reperfusion', 'intro']) s = selfTick(s, id, true)
  const ev = finishStation(s, st, 4, new Date(T0 + 300_000).toISOString(), 'iphone')
  expect(ev).toMatchObject({ kind: 'osce', stationId: 'im-chest-pain-01', ward: 'IM', type: 'history', mode: 'app', global: 4, secondsUsed: 300 })
  expect(ev.items.onset).toBe('auto')
  expect(ev.items.ecg).toBe('self')
  expect(ev.items.allergy).toBe('missed')
  expect(ev.criticalMissed).toEqual([])
  expect(ev.score).toBeCloseTo(13 / st.items.length)
})

test('self-check mode ticks everything by hand and lists critical misses', () => {
  let s = startStation(st, T0, 'self')
  s = selfTick(s, 'onset', true)
  const ev = finishStation(lockEncounter(s), st, 2, new Date(T0 + 1000).toISOString(), 'ipad')
  expect(ev.mode).toBe('self')
  expect(ev.items.onset).toBe('self')
  expect(ev.criticalMissed).toContain('location')
  expect(ev.criticalMissed).not.toContain('onset')
})

test('the Claude prompt hides the script and decodes back to the station', () => {
  const text = claudePrompt(st)
  expect(text).toContain('BEGIN STATION')
  for (const item of st.items) if (item.response) expect(text).not.toContain(item.response)
  const b64 = text.split('BEGIN STATION (base64)')[1].split('END STATION')[0].replace(/\s/g, '')
  const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))))
  expect(json.items.find((i: any) => i.id === 'onset').response).toMatch(/two hours ago/)
  expect(json.file).toBeUndefined()
})

test('a Claude score is recorded as its own mode', () => {
  const ev = claudeScoreEvent(st, 0.75, ['aspirin'], '2026-12-12T03:00:00.000Z', 'iphone')
  expect(ev).toMatchObject({ kind: 'osce', mode: 'claude', score: 0.75, criticalMissed: ['aspirin'], stationId: st.id })
})

test('pausing stops the station clock until it resumes', async () => {
  const { pauseStation, resumeStation } = await import('../../src/osce/engine')
  let s = startStation(st, T0, 'app')
  s = pauseStation(s, T0 + 60_000) // 1 min used
  expect(remaining(s, st, T0 + 10 * 60_000)).toBe(7 * 60) // 9 minutes away don't count
  s = resumeStation(s, T0 + 10 * 60_000)
  expect(remaining(s, st, T0 + 11 * 60_000)).toBe(6 * 60)
  expect(ask(s, st, 'Do you smoke?', T0 + 11 * 60_000).reply).toMatch(/pack/)
})
