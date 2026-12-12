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
  const problems: string[] = []
  const parsedIds = new Set<string>()
  let pulledQuestions = 0
  for (const f of csvs) {
    // Ids already used by *other* files; this file's own previous ids must not count, or stable ids would shift.
    const taken = new Set([...local.filter((q) => q.file !== f.path).map((q) => q.id), ...parsedIds])
    let final: ParseResult | null = null
    for (let attempt = 0; attempt < 2 && !final; attempt++) {
      const file = await gh.get(f.path)
      if (!file) break
      const r = parseBank(file.text, f.path, taken, Math.random, true)
      if (!r.questions.length && r.errors.length) {
        problems.push(`${f.path}: ${r.errors[0].message} — kept the copy already on this device.`)
        break
      }
      if (r.assignedIds.length && !r.errors.length) {
        try {
          await gh.put(f.path, serializeBank(r.questions), `questions: assign ids in ${f.path}`, file.sha)
        } catch (e) {
          if (e instanceof SyncError && e.kind === 'conflict' && attempt === 0) continue // re-read what the other device wrote
          if (!(e instanceof SyncError && e.kind === 'conflict')) throw e
        }
      }
      for (const err of r.errors) problems.push(`${f.path} row ${err.row}${err.column ? ` (${err.column})` : ''}: ${err.message}`)
      final = r
    }
    if (!final) continue
    for (const q of final.questions) parsedIds.add(q.id)
    await store.replaceFile(f.path, final.questions)
    pulledQuestions += final.questions.length
  }
  if (csvs.length) {
    const present = new Set(csvs.map((f) => f.path))
    for (const stale of new Set(local.map((q) => q.file))) {
      if (stale.startsWith('questions/') && !present.has(stale)) await store.replaceFile(stale, [])
    }
  }
  await store.setSettings({ fileProblems: problems })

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
    await gh.checkRepo()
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
