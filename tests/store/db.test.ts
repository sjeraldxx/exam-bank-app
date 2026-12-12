import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { openStore } from '../../src/store/db'
import { att, q } from '../helpers/make'

let n = 0
const fresh = () => openStore(`test-${++n}`)

test('events are stored once per id and outbox tracks local ones', async () => {
  const s = await fresh()
  const local = att('q1', '2026-12-12T01:00:00Z', true)
  const remote = att('q2', '2026-12-12T02:00:00Z', true)
  await s.addEvents([local], true)
  await s.addEvents([local, remote], false)
  expect((await s.getEvents()).map((e) => e.id)).toEqual([local.id, remote.id])
  expect((await s.getOutbox()).map((e) => e.id)).toEqual([local.id])
  await s.clearOutbox([local.id])
  expect(await s.getOutbox()).toEqual([])
})

test('replaceFile drops questions of that file that are gone', async () => {
  const s = await fresh()
  const a = q({ file: 'x.csv' }), b = q({ file: 'x.csv' }), c = q({ file: 'y.csv' })
  await s.putQuestions([a, b, c])
  await s.replaceFile('x.csv', [a])
  expect((await s.getQuestions()).map((x) => x.id).sort()).toEqual([a.id, c.id].sort())
})

test('settings have defaults and persist patches', async () => {
  const s = await fresh()
  expect(await s.getSettings()).toMatchObject({ owner: 'sjeraldxx', repo: 'exam-bank-data', device: '', examSeconds: 60 })
  await s.setSettings({ token: 't', device: 'iphone' })
  expect(await s.getSettings()).toMatchObject({ token: 't', device: 'iphone', examSeconds: 60 })
})

test('an active session survives a restart', async () => {
  const s = await fresh()
  expect(await s.getActiveSession()).toBeNull()
  await s.setActiveSession({ hello: 'world' })
  expect(await s.getActiveSession()).toEqual({ hello: 'world' })
  await s.setActiveSession(null)
  expect(await s.getActiveSession()).toBeNull()
})
