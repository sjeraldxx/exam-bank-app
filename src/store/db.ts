import { openDB, type IDBPDatabase } from 'idb'
import { EXAM_SECONDS_DEFAULT } from '../domain/config'
import type { Event, Question } from '../domain/types'

export interface Settings {
  token?: string
  owner: string
  repo: string
  device: string
  examSeconds: number
  lastSync?: string
  lastSyncError?: string
  fileProblems?: string[]
}
export const DEFAULT_SETTINGS: Settings = { owner: 'sjeraldxx', repo: 'exam-bank-data', device: '', examSeconds: EXAM_SECONDS_DEFAULT }

export interface Store {
  getQuestions(): Promise<Question[]>
  putQuestions(qs: Question[]): Promise<void>
  replaceFile(file: string, qs: Question[]): Promise<void>
  getEvents(): Promise<Event[]>
  addEvents(evs: Event[], outbox: boolean): Promise<void>
  getOutbox(): Promise<Event[]>
  clearOutbox(ids: string[]): Promise<void>
  getSettings(): Promise<Settings>
  setSettings(p: Partial<Settings>): Promise<void>
  getActiveSession(): Promise<unknown | null>
  setActiveSession(s: unknown | null): Promise<void>
}

const sortByAt = (a: Event, b: Event) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1)

export async function openStore(name = 'exam-bank'): Promise<Store> {
  const db: IDBPDatabase = await openDB(name, 1, {
    upgrade(d) {
      d.createObjectStore('questions', { keyPath: 'id' }).createIndex('file', 'file')
      d.createObjectStore('events', { keyPath: 'id' })
      d.createObjectStore('outbox', { keyPath: 'id' })
      d.createObjectStore('kv')
    },
  })
  return {
    getQuestions: () => db.getAll('questions'),
    async putQuestions(qs) {
      const tx = db.transaction('questions', 'readwrite')
      await Promise.all([...qs.map((q) => tx.store.put(q)), tx.done])
    },
    async replaceFile(file, qs) {
      const tx = db.transaction('questions', 'readwrite')
      const keep = new Set(qs.map((q) => q.id))
      const old = (await tx.store.index('file').getAllKeys(file)) as string[]
      await Promise.all([...old.filter((k) => !keep.has(k)).map((k) => tx.store.delete(k)), ...qs.map((q) => tx.store.put({ ...q, file })), tx.done])
    },
    async getEvents() {
      return ((await db.getAll('events')) as Event[]).sort(sortByAt)
    },
    async addEvents(evs, outbox) {
      const tx = db.transaction(['events', 'outbox'], 'readwrite')
      const ops: Promise<unknown>[] = []
      for (const e of evs) {
        ops.push(tx.objectStore('events').put(e))
        if (outbox) ops.push(tx.objectStore('outbox').put(e))
      }
      await Promise.all([...ops, tx.done])
    },
    async getOutbox() {
      return ((await db.getAll('outbox')) as Event[]).sort(sortByAt)
    },
    async clearOutbox(ids) {
      const tx = db.transaction('outbox', 'readwrite')
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done])
    },
    async getSettings() {
      return { ...DEFAULT_SETTINGS, ...((await db.get('kv', 'settings')) ?? {}) }
    },
    async getActiveSession() {
      return (await db.get('kv', 'session')) ?? null
    },
    async setActiveSession(s) {
      if (s === null) await db.delete('kv', 'session')
      else await db.put('kv', s, 'session')
    },
    async setSettings(p) {
      const cur = (await db.get('kv', 'settings')) ?? {}
      await db.put('kv', { ...cur, ...p }, 'settings')
    },
  }
}
