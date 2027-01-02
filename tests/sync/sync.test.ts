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

const v11 = () => fx('v11.csv')
const credits = 'file,title,author,license,license_url,source_url,retrieved\nmedia/im/ecg-inferior-stemi.jpg,Inferior STEMI,Dr X,CC BY-SA 4.0,,https://commons.wikimedia.org/wiki/File:X.jpg,2026-12-12\n'

test('pulls cases, credits, stations and only the images questions use', async () => {
  const { store, gh, fake } = await setup({
    'questions/clinical.csv': v11(),
    'cases/im.csv': 'case,title,text,media\nCASE-acs-1,Chest pain,A 58-year-old vendor has chest pain.,\n',
    'media/credits.csv': credits,
    'media/im/ecg-inferior-stemi.jpg': 'JPEG-ECG',
    'media/path/kidney.jpg': 'JPEG-K1',
    'media/path/kidney-zoom.jpg': 'JPEG-K2',
    'media/unused/x.jpg': 'JPEG-UNUSED',
    'osce/im/im-chest-pain-01.json': fx('station-im.json'),
  })
  await sync(store, gh, new Date())
  expect((await store.getCases()).map((c) => c.id)).toEqual(['CASE-acs-1'])
  expect((await store.getCredits()).get('media/im/ecg-inferior-stemi.jpg')?.author).toBe('Dr X')
  expect((await store.getStations()).map((s) => s.id)).toEqual(['im-chest-pain-01'])
  expect([...(await store.mediaIndex()).keys()].sort()).toEqual(['media/im/ecg-inferior-stemi.jpg', 'media/path/kidney-zoom.jpg', 'media/path/kidney.jpg'])
  expect(await (await store.getMedia('media/im/ecg-inferior-stemi.jpg'))!.text()).toBe('JPEG-ECG')
  const rawGets = () => fake.calls.filter((c) => c.method === 'GET' && c.path.startsWith('media/') && c.path.endsWith('.jpg')).length
  const before = rawGets()
  await sync(store, gh, new Date())
  expect(rawGets()).toBe(before) // unchanged images are not downloaded again
})

test('images no longer used are removed from the device', async () => {
  const { store, gh, fake } = await setup({ 'questions/clinical.csv': v11(), 'media/im/ecg-inferior-stemi.jpg': 'J', 'media/path/kidney.jpg': 'K', 'media/path/kidney-zoom.jpg': 'Z' })
  await sync(store, gh, new Date())
  fake.files.delete('questions/clinical.csv')
  fake.files.set('questions/plain.csv', { text: fx('valid.csv'), sha: 'p' })
  await sync(store, gh, new Date())
  expect([...(await store.mediaIndex()).keys()]).toEqual([])
})

test('a bad station or a missing image is reported, the rest still syncs', async () => {
  const bad = JSON.parse(fx('station-im.json'))
  bad.ward = 'ER'
  const { store, gh } = await setup({
    'questions/clinical.csv': v11(),
    'media/im/ecg-inferior-stemi.jpg': 'J',
    'osce/im/good.json': fx('station-im.json'),
    'osce/im/bad.json': JSON.stringify({ ...bad, id: 'bad-1' }),
  })
  await sync(store, gh, new Date())
  expect((await store.getStations()).map((s) => s.id)).toEqual(['im-chest-pain-01'])
  const problems = (await store.getSettings()).fileProblems!.join('\n')
  expect(problems).toMatch(/osce\/im\/bad\.json.*ward/)
  expect(problems).toMatch(/media\/path\/kidney\.jpg/)
})

test('an image download failure does not fail the sync', async () => {
  const { store, gh, fake } = await setup({ 'questions/clinical.csv': v11(), 'media/im/ecg-inferior-stemi.jpg': 'J', 'media/path/kidney.jpg': 'K', 'media/path/kidney-zoom.jpg': 'Z' })
  fake.failures.push({ method: 'GET', path: 'media/path/kidney.jpg', status: 500, times: 99 })
  await expect(sync(store, gh, new Date())).resolves.toBeTruthy()
  expect((await store.getSettings()).fileProblems!.join('\n')).toMatch(/kidney\.jpg/)
  expect((await store.mediaIndex()).has('media/im/ecg-inferior-stemi.jpg')).toBe(true)
})

test('after an answer, a push-only sync reads nothing but its own history file', async () => {
  const { store, gh, fake } = await setup({ 'questions/anat.csv': fx('valid.csv'), 'osce/im/a.json': fx('station-im.json') })
  await sync(store, gh, new Date())
  fake.calls.length = 0
  await store.addEvents([att('q1', '2026-12-12T03:00:00Z', true)], true)
  const r = await sync(store, gh, new Date(), { full: false })
  expect(r.pushed).toBe(1)
  expect(fake.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET history/iphone-15/2026-12.jsonl', 'PUT history/iphone-15/2026-12.jsonl'])
})

test('a full sync with nothing changed downloads no files', async () => {
  const { store, gh, fake } = await setup({
    'questions/anat.csv': fx('valid.csv'), 'osce/im/a.json': fx('station-im.json'),
    'history/ipad/2026-12.jsonl': toJsonl([att('q9', '2026-12-01T00:00:00Z', true, 'sure', { device: 'ipad' })]),
  })
  await sync(store, gh, new Date())
  await sync(store, gh, new Date()) // ids were written back on the first sync
  fake.calls.length = 0
  await sync(store, gh, new Date())
  expect(fake.calls.filter((c) => c.method === 'GET' && !c.path.startsWith('<'))).toEqual([])
  expect(await store.getQuestions()).toHaveLength(3)
  expect(await store.getStations()).toHaveLength(1)
})

test('problems in an unchanged file are still reported', async () => {
  const bad = fx('valid.csv').trim().split('\n')
  bad[1] = bad[1].replace(',B,"The long', ',F,"The long')
  const { store, gh } = await setup({ 'questions/bad.csv': bad.join('\n') })
  await sync(store, gh, new Date())
  await sync(store, gh, new Date())
  expect((await store.getSettings()).fileProblems).toEqual([expect.stringContaining('questions/bad.csv row 2')])
})

test("GitHub's hourly limit is reported as a limit, not a bad token", async () => {
  const { store, gh, fake } = await setup()
  fake.failures.push({ status: 403, headers: { 'x-ratelimit-remaining': '0' }, times: 99 })
  const err = await sync(store, gh, new Date()).catch((e) => e)
  expect(err.kind).toBe('rate')
  expect(err.message).toMatch(/hourly limit/i)
  expect(err.message).not.toMatch(/token/i)
})

test('a full pull is due on first run and every 10 minutes, otherwise uploads only', async () => {
  const { needsFullSync } = await import('../../src/sync/sync')
  const now = new Date('2026-12-12T03:00:00Z')
  expect(needsFullSync(undefined, now)).toBe(true)
  expect(needsFullSync('2026-12-12T02:55:00Z', now)).toBe(false)
  expect(needsFullSync('2026-12-12T02:49:59Z', now)).toBe(true)
})

test('course lessons and diagrams sync; a broken lesson keeps the old copy; removed ones go', async () => {
  const { lessonJson, SVG } = await import('../helpers/course')
  const good = JSON.stringify(lessonJson())
  const { store, gh, fake } = await setup({ 'course/lessons/01.json': good, 'course/diagrams/wall.svg': SVG })
  await sync(store, gh, new Date())
  let c = await store.getCourse()
  expect(c.lessons.map((l) => l.id)).toEqual(['wall-layers'])
  expect(c.svgs.has('wall')).toBe(true)

  const set = (path: string, text: string) => fake.files.set(path, { text, sha: `${path}-${text.length}-${Math.random()}` })
  set('course/lessons/01.json', JSON.stringify(lessonJson({ minutes: 40 })))
  set('course/lessons/02.json', JSON.stringify(lessonJson({ id: 'no-diagram', diagrams: [{ id: 'missing', title: 'x', parts: [{ id: 'eo', name: 'E', aliases: [] }] }], steps: [{ type: 'diagram', diagram: 'missing', caption: '' }], items: [{ id: 'i1', type: 'label', diagram: 'missing', part: 'eo' }] })))
  await sync(store, gh, new Date())
  c = await store.getCourse()
  expect(c.lessons.map((l) => l.id)).toEqual(['wall-layers'])
  expect(c.lessons[0].minutes).toBe(12)
  const problems = (await store.getSettings()).fileProblems!.join('\n')
  expect(problems).toMatch(/course\/lessons\/01\.json.*minutes/)
  expect(problems).toMatch(/course\/lessons\/02\.json.*missing/)

  fake.files.set('course/diagrams/missing.svg', { text: '<svg><path data-part="eo"/><text data-label="eo">E</text></svg>', sha: 'm1' })
  await sync(store, gh, new Date())
  expect((await store.getCourse()).lessons.map((l) => l.id).sort()).toEqual(['no-diagram', 'wall-layers'])

  fake.files.delete('course/lessons/01.json')
  fake.files.delete('course/lessons/02.json')
  await sync(store, gh, new Date())
  expect((await store.getCourse()).lessons).toEqual([])
})

test('a changed diagram that breaks a lesson is kept out, and the problem is reported', async () => {
  const { lessonJson, SVG } = await import('../helpers/course')
  const { store, gh, fake } = await setup({ 'course/lessons/01.json': JSON.stringify(lessonJson()), 'course/diagrams/wall.svg': SVG })
  await sync(store, gh, new Date())
  fake.files.set('course/diagrams/wall.svg', { text: SVG.replace('data-part="io"', 'data-part="gone"'), sha: 'broken-1' })
  await sync(store, gh, new Date())
  expect((await store.getCourse()).svgs.get('wall')).toBe(SVG)
  expect((await store.getSettings()).fileProblems!.join('\n')).toMatch(/course\/diagrams\/wall\.svg.*io/)
  fake.files.set('course/diagrams/wall.svg', { text: '<svg><rect', sha: 'broken-2' })
  await sync(store, gh, new Date())
  expect((await store.getCourse()).svgs.get('wall')).toBe(SVG)
  expect((await store.getSettings()).fileProblems!.join('\n')).toMatch(/wall\.svg.*not valid/)
})

test('pulls fix notes for reports, and a broken fixes file leaves none', async () => {
  const { store, gh } = await setup({ 'reports/fixes.json': '{"f1":{"note":"Key fixed","at":"2026-12-11"}}' })
  await sync(store, gh, new Date('2026-12-12T00:00:00Z'))
  expect(await store.getFixes()).toEqual({ f1: { note: 'Key fixed', at: '2026-12-11' } })
  const b = await setup({ 'reports/fixes.json': '{oops' })
  await expect(sync(b.store, b.gh, new Date('2026-12-12T00:00:00Z'))).resolves.toBeTruthy()
  expect(await b.store.getFixes()).toEqual({})
})

test('rx drug cards and cases sync; a case with an unknown drug is skipped; removed files go', async () => {
  const { caseJson, drugJson } = await import('../helpers/rx')
  const { store, gh, fake } = await setup({ 'rx/drugs/amoxicillin.json': drugJson(), 'rx/cases/p1.json': caseJson() })
  await sync(store, gh, new Date())
  let c = await store.getCourse()
  expect(c.drugs.map((d) => d.id)).toEqual(['amoxicillin'])
  expect(c.rxCases.map((x) => x.id)).toEqual(['rx-pneumonia-child-1'])
  expect(c.lessons).toEqual([])
  fake.files.set('rx/cases/p2.json', { text: caseJson({ id: 'rx-2', drugs: ['cotrimoxazole'] }), sha: 'p2' })
  await sync(store, gh, new Date())
  c = await store.getCourse()
  expect(c.rxCases.map((x) => x.id)).toEqual(['rx-pneumonia-child-1'])
  expect((await store.getSettings()).fileProblems!.join('\n')).toMatch(/rx\/cases\/p2\.json.*cotrimoxazole/)
  fake.files.delete('rx/cases/p1.json')
  fake.files.delete('rx/cases/p2.json')
  fake.files.delete('rx/drugs/amoxicillin.json')
  await sync(store, gh, new Date())
  c = await store.getCourse()
  expect([c.rxCases.length, c.drugs.length]).toEqual([0, 0])
})
