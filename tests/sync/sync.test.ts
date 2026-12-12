import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { parseBank } from '../../src/csv/bank'
import { fromJsonl, toJsonl } from '../../src/events/log'
import { openStore } from '../../src/store/db'
import { GitHub, SyncError } from '../../src/sync/github'
import { importToRepo, sync } from '../../src/sync/sync'
import { fakeGithub } from '../helpers/fakeGithub'
import { fx } from '../helpers/fx'
import { att } from '../helpers/make'

let n = 0
async function setup(files: Record<string, string> = {}) {
  const store = await openStore(`sync-${++n}`)
  await store.setSettings({ token: 't', device: 'iPhone 15' })
  const fake = fakeGithub(files)
  const gh = new GitHub('t', 'sjeraldxx', 'exam-bank-data', fake.fetch)
  return { store, fake, gh }
}
const csvWithIds = () => {
  const r = parseBank(fx('valid.csv'), 'x', new Set())
  return r
}

test('pull builds the bank from every csv and events from every device file', async () => {
  const a = csvWithIds()
  const lines = fx('valid.csv').trim().split('\n')
  const { store, gh } = await setup({
    'questions/anat.csv': (await import('../../src/csv/bank')).serializeBank(a.questions),
    'questions/two.csv': [lines[0], lines[1].replace(/^,/, 'ANAT-zzzzzz,')].join('\n'),
    'history/ipad/2026-12.jsonl': toJsonl([att('q1', '2026-12-01T00:00:00Z', true, 'sure', { device: 'ipad' })]),
    'README.md': '# hi',
  })
  const r = await sync(store, gh, new Date('2026-12-12T00:00:00Z'))
  expect(r).toMatchObject({ pulledQuestions: 4, pulledEvents: 1, pushed: 0 })
  const qs = await store.getQuestions()
  expect(qs.find((q) => q.id === 'ANAT-zzzzzz')!.file).toBe('questions/two.csv')
  expect((await store.getSettings()).lastSync).toBeTruthy()
})

test('push appends own events to this device and month, keeping earlier lines', async () => {
  const old = att('q0', '2026-12-01T00:00:00Z', true, 'sure', { device: 'iphone-15' })
  const { store, gh, fake } = await setup({ 'history/iphone-15/2026-12.jsonl': toJsonl([old]) })
  const mine = att('q1', '2026-12-12T03:00:00Z', false, 'sure', { device: 'iphone-15' })
  await store.addEvents([mine], true)
  const r = await sync(store, gh, new Date('2026-12-12T04:00:00Z'))
  expect(r.pushed).toBe(1)
  expect(fromJsonl(fake.files.get('history/iphone-15/2026-12.jsonl')!.text).map((e) => e.id)).toEqual([old.id, mine.id])
  expect(await store.getOutbox()).toEqual([])
})

test('a write conflict is retried once', async () => {
  const { store, gh, fake } = await setup({ 'history/iphone-15/2026-12.jsonl': '' })
  await store.addEvents([att('q1', '2026-12-12T03:00:00Z', true)], true)
  fake.failures.push({ method: 'PUT', status: 409, times: 1 })
  await sync(store, gh, new Date())
  expect(fake.calls.filter((c) => c.method === 'PUT')).toHaveLength(2)
  expect(await store.getOutbox()).toEqual([])
})

test('sync failure keeps local data', async () => {
  const { store, gh, fake } = await setup()
  await store.putQuestions(csvWithIds().questions)
  const local = att('q1', '2026-12-12T03:00:00Z', true)
  await store.addEvents([local], true)
  fake.failures.push({ network: true, times: 99 })
  await expect(sync(store, gh, new Date())).rejects.toMatchObject({ kind: 'network' })
  expect(await store.getQuestions()).toHaveLength(3)
  expect((await store.getOutbox()).map((e) => e.id)).toEqual([local.id])
  expect((await store.getSettings()).lastSyncError).toBeTruthy()
})

test('bad token is an auth error', async () => {
  const { store, gh, fake } = await setup()
  fake.failures.push({ status: 401, times: 99 })
  const err = await sync(store, gh, new Date()).catch((e) => e)
  expect(err).toBeInstanceOf(SyncError)
  expect(err.kind).toBe('auth')
})

test('import writes a csv with ids filled and adds questions locally', async () => {
  const { store, gh, fake } = await setup({ 'questions/cardio.csv': 'x' })
  const r = parseBank(fx('valid.csv'), 'pending', new Set())
  const path = await importToRepo(store, gh, 'Cardio', r)
  expect(path).toBe('questions/cardio-2.csv')
  const written = parseBank(fake.files.get(path)!.text, path, new Set())
  expect(written.assignedIds).toEqual([])
  expect(written.questions.map((q) => q.id)).toEqual(r.questions.map((q) => q.id))
  expect((await store.getQuestions()).every((q) => q.file === path)).toBe(true)
})

test('pull writes generated ids back so they stay stable', async () => {
  const { store, gh, fake } = await setup({ 'questions/new.csv': fx('valid.csv') })
  await sync(store, gh, new Date())
  const ids1 = (await store.getQuestions()).map((q) => q.id).sort()
  const back = parseBank(fake.files.get('questions/new.csv')!.text, 'x', new Set())
  expect(back.assignedIds).toEqual([])
  await sync(store, gh, new Date())
  expect((await store.getQuestions()).map((q) => q.id).sort()).toEqual(ids1)
})

test('questions from a deleted file disappear on pull', async () => {
  const { store, gh } = await setup({ 'questions/keep.csv': fx('valid.csv') })
  await store.putQuestions([{ ...csvWithIds().questions[0], id: 'OLD-1', file: 'questions/gone.csv' }])
  await sync(store, gh, new Date())
  expect((await store.getQuestions()).some((q) => q.id === 'OLD-1')).toBe(false)
})

test('a repo GitHub says it cannot find never wipes the local bank', async () => {
  const { store, gh, fake } = await setup()
  await store.putQuestions(csvWithIds().questions.map((q) => ({ ...q, file: 'questions/anat.csv' })))
  fake.state.repoMissing = true
  await expect(sync(store, gh, new Date())).rejects.toMatchObject({ kind: 'auth' })
  expect(await store.getQuestions()).toHaveLength(3)
})

test('an empty questions folder does not delete a non-empty local bank', async () => {
  const { store, gh } = await setup({ 'history/.keep': '' })
  await store.putQuestions(csvWithIds().questions.map((q) => ({ ...q, file: 'questions/anat.csv' })))
  await sync(store, gh, new Date())
  expect(await store.getQuestions()).toHaveLength(3)
})

test('concurrent id write-back keeps the ids the other device already wrote', async () => {
  const { store, gh, fake } = await setup({ 'questions/new.csv': fx('valid.csv') })
  const other = (await import('../../src/csv/bank')).serializeBank(
    parseBank(fx('valid.csv'), 'x', new Set()).questions.map((q, i) => ({ ...q, id: `ANAT-other${i}` })),
  )
  fake.failures.push({ method: 'PUT', path: 'questions/new.csv', status: 409, times: 1, before: () => fake.files.set('questions/new.csv', { text: other, sha: 'other' }) })
  await sync(store, gh, new Date())
  expect((await store.getQuestions()).map((q) => q.id).sort()).toEqual(['ANAT-other0', 'ANAT-other1', 'ANAT-other2'])
  expect(fake.files.get('questions/new.csv')!.text).toBe(other)
})

test('a csv with a bad row keeps stable ids across syncs and reports the problem', async () => {
  const bad = fx('valid.csv').trim().split('\n')
  bad[1] = bad[1].replace(',B,"The long', ',F,"The long')
  const { store, gh, fake } = await setup({ 'questions/bad.csv': bad.join('\n') })
  await sync(store, gh, new Date())
  const ids1 = (await store.getQuestions()).map((q) => q.id).sort()
  await sync(store, gh, new Date())
  expect((await store.getQuestions()).map((q) => q.id).sort()).toEqual(ids1)
  expect(ids1).toHaveLength(2)
  expect(fake.files.get('questions/bad.csv')!.text).toBe(bad.join('\n')) // never rewritten, so the bad row isn't lost
  expect((await store.getSettings()).fileProblems).toEqual([expect.stringContaining('questions/bad.csv row 2')])
})

test('a csv with a broken header keeps the previous copy on the device', async () => {
  const { store, gh, fake } = await setup({ 'questions/anat.csv': fx('valid.csv') })
  await sync(store, gh, new Date())
  fake.files.set('questions/anat.csv', { text: 'id,stem\n,hello', sha: 'broken' })
  await sync(store, gh, new Date())
  expect(await store.getQuestions()).toHaveLength(3)
  expect((await store.getSettings()).fileProblems?.[0]).toContain('Missing column')
})
