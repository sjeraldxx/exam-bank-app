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

test('a version 1 database upgrades without losing questions or events', async () => {
  const { openDB } = await import('idb')
  const name = `upgrade-${Date.now()}`
  const v1 = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore('questions', { keyPath: 'id' }).createIndex('file', 'file')
      d.createObjectStore('events', { keyPath: 'id' })
      d.createObjectStore('outbox', { keyPath: 'id' })
      d.createObjectStore('kv')
    },
  })
  await v1.put('questions', q({ id: 'KEEP-1' }))
  await v1.put('events', att('KEEP-1', '2026-12-01T00:00:00Z', true))
  v1.close()
  const s = await openStore(name)
  expect((await s.getQuestions()).map((x) => x.id)).toEqual(['KEEP-1'])
  expect(await s.getEvents()).toHaveLength(1)
  expect(await s.getStations()).toEqual([])
})

test('media, cases, credits and stations round-trip', async () => {
  const s = await fresh()
  await s.putMedia('media/im/a.jpg', 'sha1', new Blob(['x'], { type: 'image/jpeg' }))
  expect((await s.mediaIndex()).get('media/im/a.jpg')).toBe('sha1')
  expect(await s.getMedia('media/im/a.jpg')).not.toBeNull()
  await s.deleteMedia('media/im/a.jpg')
  expect(await s.getMedia('media/im/a.jpg')).toBeNull()
  await s.putCases('cases/im.csv', [{ id: 'C1', title: 't', text: 'x', media: [], file: 'cases/im.csv' }])
  await s.putCases('cases/im.csv', [{ id: 'C2', title: 't', text: 'y', media: [], file: 'cases/im.csv' }])
  expect((await s.getCases()).map((c) => c.id)).toEqual(['C2'])
  await s.setCredits(new Map([['media/im/a.jpg', { file: 'media/im/a.jpg', title: 't', author: 'a', license: 'CC0', licenseUrl: '', sourceUrl: '', retrieved: '' }]]))
  expect((await s.getCredits()).get('media/im/a.jpg')?.author).toBe('a')
  const st = { id: 'im-1', file: 'osce/im/im-1.json' } as any
  await s.replaceStationFile('osce/im/im-1.json', st)
  expect((await s.getStations()).map((x) => x.id)).toEqual(['im-1'])
  await s.replaceStationFile('osce/im/im-1.json', null)
  expect(await s.getStations()).toEqual([])
})

test('questions saved by the phase 1 app (media as text, no case) load in the new shape', async () => {
  const { openDB } = await import('idb')
  const name = `legacy-q-${Date.now()}`
  const v1 = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore('questions', { keyPath: 'id' }).createIndex('file', 'file')
      d.createObjectStore('events', { keyPath: 'id' })
      d.createObjectStore('outbox', { keyPath: 'id' })
      d.createObjectStore('kv')
    },
  })
  const old: any = { ...q({ id: 'OLD-1' }), media: '' }
  delete old.case
  await v1.put('questions', old)
  v1.close()
  const s = await openStore(name)
  expect((await s.getQuestions())[0]).toMatchObject({ id: 'OLD-1', media: [], case: '', type: 'mcq' })
})

test('a version 3 database upgrades to hold course files and keeps its questions', async () => {
  const { openDB } = await import('idb')
  const name = `upgrade3-${Date.now()}`
  const v3 = await openDB(name, 3, {
    upgrade(d) {
      d.createObjectStore('questions', { keyPath: 'id' }).createIndex('file', 'file')
      d.createObjectStore('events', { keyPath: 'id' })
      d.createObjectStore('outbox', { keyPath: 'id' })
      d.createObjectStore('kv')
      d.createObjectStore('cases', { keyPath: 'id' }).createIndex('file', 'file')
      d.createObjectStore('stations', { keyPath: 'id' }).createIndex('file', 'file')
      d.createObjectStore('media')
      d.createObjectStore('notefiles')
    },
  })
  await v3.put('questions', q({ id: 'KEEP-3' }))
  v3.close()
  const s = await openStore(name)
  expect((await s.getQuestions()).map((x) => x.id)).toEqual(['KEEP-3'])
  const { parseLesson } = await import('../../src/course/parse')
  const { lessonJson, SVG } = await import('../helpers/course')
  const lesson = parseLesson(JSON.stringify(lessonJson()), 'course/lessons/01.json').lesson!
  await s.putCourseFile('course/lessons/01.json', { lesson })
  await s.putCourseFile('course/diagrams/wall.svg', { svg: SVG })
  let c = await s.getCourse()
  expect(c.lessons.map((l) => l.id)).toEqual(['wall-layers'])
  expect(c.svgs.get('wall')).toBe(SVG)
  expect(c.files.sort()).toEqual(['course/diagrams/wall.svg', 'course/lessons/01.json'])
  await s.putCourseFile('course/lessons/01.json', null)
  c = await s.getCourse()
  expect(c.lessons).toEqual([])
})
