import { parseBank, serializeBank, type ParseResult } from '../csv/bank'
import type { Event } from '../domain/types'
import { eventFilePath, fromJsonl, mergeEvents, toJsonl } from '../events/log'
import type { Store } from '../store/db'
import { GitHub, SyncError } from './github'

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof SyncError && e.kind === 'conflict') return fn()
    throw e
  }
}

async function push(store: Store, gh: GitHub, device: string): Promise<number> {
  const outbox = await store.getOutbox()
  const groups = new Map<string, Event[]>()
  for (const e of outbox) {
    const p = eventFilePath(device, e.at)
    groups.set(p, [...(groups.get(p) ?? []), e])
  }
  for (const [path, evs] of groups) {
    await withRetry(async () => {
      const cur = await gh.get(path)
      const merged = mergeEvents(cur ? fromJsonl(cur.text) : [], evs)
      await gh.put(path, toJsonl(merged), `history: ${evs.length} event(s) from ${device}`, cur?.sha)
    })
    await store.clearOutbox(evs.map((e) => e.id))
  }
  return outbox.length
}

async function pull(store: Store, gh: GitHub) {
  const csvs = (await gh.list('questions')).filter((f) => f.type === 'file' && f.path.toLowerCase().endsWith('.csv'))
  const local = await store.getQuestions()
  const taken = new Set(local.map((q) => q.id))
  let pulledQuestions = 0
  for (const f of csvs) {
    const file = await gh.get(f.path)
    if (!file) continue
    const r = parseBank(file.text, f.path, taken)
    for (const q of r.questions) taken.add(q.id)
    if (r.assignedIds.length && r.errors.length === 0) {
      await withRetry(async () => {
        const cur = await gh.get(f.path)
        await gh.put(f.path, serializeBank(r.questions), `questions: assign ids in ${f.path}`, cur?.sha)
      })
    }
    await store.replaceFile(f.path, r.questions)
    pulledQuestions += r.questions.length
  }
  const present = new Set(csvs.map((f) => f.path))
  for (const stale of new Set(local.map((q) => q.file))) if (!present.has(stale)) await store.replaceFile(stale, [])

  let pulledEvents = 0
  for (const dir of (await gh.list('history')).filter((d) => d.type === 'dir')) {
    for (const f of await gh.list(dir.path)) {
      if (f.type !== 'file' || !f.path.endsWith('.jsonl')) continue
      const file = await gh.get(f.path)
      if (!file) continue
      const evs = fromJsonl(file.text)
      await store.addEvents(evs, false)
      pulledEvents += evs.length
    }
  }
  return { pulledQuestions, pulledEvents }
}

export async function sync(store: Store, gh: GitHub, now: Date) {
  const settings = await store.getSettings()
  try {
    const pushed = await push(store, gh, settings.device || 'device')
    const { pulledQuestions, pulledEvents } = await pull(store, gh)
    await store.setSettings({ lastSync: now.toISOString(), lastSyncError: undefined })
    return { pulledQuestions, pulledEvents, pushed }
  } catch (e) {
    const err = e instanceof SyncError ? e : new SyncError('unknown', String((e as Error)?.message ?? e))
    await store.setSettings({ lastSyncError: err.message })
    throw err
  }
}

export function slugFile(name: string): string {
  return name.trim().toLowerCase().replace(/\.csv$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'import'
}

export async function importToRepo(store: Store, gh: GitHub, fileName: string, result: ParseResult): Promise<string> {
  const existing = new Set((await gh.list('questions')).map((f) => f.path))
  const base = slugFile(fileName)
  let path = `questions/${base}.csv`
  for (let i = 2; existing.has(path); i++) path = `questions/${base}-${i}.csv`
  const qs = result.questions.map((q) => ({ ...q, file: path }))
  await gh.put(path, serializeBank(qs), `questions: import ${qs.length} from ${fileName}`)
  await store.putQuestions(qs)
  return path
}
