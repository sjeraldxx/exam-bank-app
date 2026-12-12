import { parseBank, serializeBank, type ParseResult } from '../csv/bank'
import { parseCases, parseCredits } from '../csv/cases'
import { parseStation } from '../osce/station'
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
  await pullClinical(store, gh, problems)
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

/** Phase 2–3 content: case texts, image credits, OSCE stations, and the images they use. */
async function pullClinical(store: Store, gh: GitHub, problems: string[]) {
  // Case texts
  const caseFiles = (await gh.listTree('cases')).filter((f) => f.path.toLowerCase().endsWith('.csv'))
  const caseFileSet = new Set(caseFiles.map((f) => f.path))
  for (const f of caseFiles) {
    const file = await gh.get(f.path)
    if (!file) continue
    const r = parseCases(file.text, f.path)
    for (const e of r.errors) problems.push(`${f.path} row ${e.row}${e.column ? ` (${e.column})` : ''}: ${e.message}`)
    if (r.cases.length || !r.errors.length) await store.putCases(f.path, r.cases)
  }
  for (const stale of new Set((await store.getCases()).map((c) => c.file))) if (!caseFileSet.has(stale)) await store.putCases(stale, [])

  // Image credits
  const creditsFile = await gh.get('media/credits.csv')
  if (creditsFile) {
    const r = parseCredits(creditsFile.text)
    for (const e of r.errors) problems.push(`media/credits.csv row ${e.row}${e.column ? ` (${e.column})` : ''}: ${e.message}`)
    await store.setCredits(r.credits)
  }

  // OSCE stations
  const stationFiles = (await gh.listTree('osce')).filter((f) => f.path.toLowerCase().endsWith('.json'))
  const stationFileSet = new Set(stationFiles.map((f) => f.path))
  for (const f of stationFiles) {
    const file = await gh.get(f.path)
    if (!file) continue
    const r = parseStation(file.text, f.path)
    if (!r.station) {
      problems.push(`${f.path}: ${r.errors.slice(0, 3).join('; ')} — station skipped.`)
      continue // keep any copy already on the device
    }
    await store.replaceStationFile(f.path, r.station)
  }
  for (const stale of new Set((await store.getStations()).map((s) => s.file))) if (!stationFileSet.has(stale)) await store.replaceStationFile(stale, null)

  // Images: only those something uses, only when changed
  const referenced = new Set<string>()
  for (const q of await store.getQuestions()) q.media.forEach((m) => referenced.add(m))
  for (const c of await store.getCases()) c.media.forEach((m) => referenced.add(m))
  for (const st of await store.getStations()) {
    st.media.forEach((m) => referenced.add(m))
    st.items.forEach((i) => i.media.forEach((m) => referenced.add(m)))
  }
  const remote = new Map((await gh.listTree('media')).filter((f) => f.type === 'file').map((f) => [f.path, f.sha]))
  const cached = await store.mediaIndex()
  for (const path of referenced) {
    const sha = remote.get(path)
    if (!sha) {
      problems.push(`${path}: image is used by a question but isn't in the bank.`)
      continue
    }
    if (cached.get(path) === sha) continue
    try {
      await store.putMedia(path, sha, await gh.getRaw(path))
    } catch (e) {
      if (e instanceof SyncError && (e.kind === 'network' || e.kind === 'auth')) throw e
      problems.push(`${path}: couldn't download (${(e as Error).message}) — will retry next sync.`)
    }
  }
  for (const path of cached.keys()) if (!referenced.has(path) || !remote.has(path)) await store.deleteMedia(path)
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
