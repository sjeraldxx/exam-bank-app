import { openDB, type IDBPDatabase } from 'idb'
import { EXAM_SECONDS_DEFAULT } from '../domain/config'
import type { Case, Credit } from '../csv/cases'
import type { Event, Question, Station } from '../domain/types'

export interface Settings {
  token?: string
  owner: string
  repo: string
  device: string
  examSeconds: number
  lastSync?: string
  lastSyncError?: string
  lastFullSync?: string
  fileProblems?: string[]
  /** Welcome screen done (or skipped) on this device. */
  welcomed?: boolean
  defaultSessionSize?: number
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
  /** Last-seen sha (and problems found) per repo file, so unchanged files aren't downloaded again. */
  getShas(): Promise<Record<string, { sha: string; problems: string[] }>>
  setShas(s: Record<string, { sha: string; problems: string[] }>): Promise<void>
  getActiveStation(): Promise<unknown | null>
  setActiveStation(s: unknown | null): Promise<void>
  getCases(): Promise<Case[]>
  putCases(file: string, cases: Case[]): Promise<void>
  getCredits(): Promise<Map<string, Credit>>
  setCredits(c: Map<string, Credit>): Promise<void>
  getStations(): Promise<Station[]>
  replaceStationFile(file: string, station: Station | null): Promise<void>
  putMedia(path: string, sha: string, blob: Blob): Promise<void>
  getMedia(path: string): Promise<Blob | null>
  mediaIndex(): Promise<Map<string, string>>
  deleteMedia(path: string): Promise<void>
}

/** Questions saved by the phase 1 app stored media as text and had no case or row; bring them to the current shape. */
export function normalizeQuestion(q: any): Question {
  return {
    ...q,
    type: q.type || 'mcq',
    media: Array.isArray(q.media) ? q.media : typeof q.media === 'string' && q.media ? q.media.split('|').filter(Boolean) : [],
    case: typeof q.case === 'string' ? q.case : '',
    row: typeof q.row === 'number' ? q.row : 0,
  }
}

const sortByAt = (a: Event, b: Event) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1)

export async function openStore(name = 'exam-bank'): Promise<Store> {
  const db: IDBPDatabase = await openDB(name, 2, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('questions', { keyPath: 'id' }).createIndex('file', 'file')
        d.createObjectStore('events', { keyPath: 'id' })
        d.createObjectStore('outbox', { keyPath: 'id' })
        d.createObjectStore('kv')
      }
      if (oldVersion < 2) {
        d.createObjectStore('cases', { keyPath: 'id' }).createIndex('file', 'file')
        d.createObjectStore('stations', { keyPath: 'id' }).createIndex('file', 'file')
        d.createObjectStore('media') // key: path → { sha, blob }
      }
    },
  })
  const replaceByFile = async (storeName: 'cases' | 'stations', file: string, items: { id: string }[]) => {
    const tx = db.transaction(storeName, 'readwrite')
    const old = (await tx.store.index('file').getAllKeys(file)) as string[]
    const keep = new Set(items.map((x) => x.id))
    await Promise.all([...old.filter((k) => !keep.has(k)).map((k) => tx.store.delete(k)), ...items.map((x) => tx.store.put({ ...x, file })), tx.done])
  }
  return {
    async getQuestions() {
      // Questions saved by the phase 1 app stored media as text and had no case; bring them to the current shape.
      return ((await db.getAll('questions')) as any[]).map(normalizeQuestion)
    },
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
    getCases: () => db.getAll('cases'),
    putCases: (file, cases) => replaceByFile('cases', file, cases),
    async getCredits() {
      const rows = ((await db.get('kv', 'credits')) ?? []) as Credit[]
      return new Map(rows.map((c) => [c.file, c]))
    },
    async setCredits(c) {
      await db.put('kv', [...c.values()], 'credits')
    },
    getStations: () => db.getAll('stations'),
    replaceStationFile: (file, station) => replaceByFile('stations', file, station ? [station] : []),
    async putMedia(path, sha, blob) {
      await db.put('media', { sha, blob }, path)
    },
    async getMedia(path) {
      return ((await db.get('media', path)) as { blob: Blob } | undefined)?.blob ?? null
    },
    async mediaIndex() {
      const tx = db.transaction('media')
      const out = new Map<string, string>()
      let cur = await tx.store.openCursor()
      while (cur) {
        out.set(String(cur.key), (cur.value as { sha: string }).sha)
        cur = await cur.continue()
      }
      return out
    },
    async deleteMedia(path) {
      await db.delete('media', path)
    },
    async getShas() {
      return (await db.get('kv', 'shas')) ?? {}
    },
    async setShas(s) {
      await db.put('kv', s, 'shas')
    },
    async getActiveStation() {
      return (await db.get('kv', 'station')) ?? null
    },
    async setActiveStation(st) {
      if (st === null) await db.delete('kv', 'station')
      else await db.put('kv', st, 'station')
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
