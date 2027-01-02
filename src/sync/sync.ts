import { FIXES_PATH, parseFixes } from '../review/reports'
import { parseBank, serializeBank, type ParseResult } from '../csv/bank'
import { parseCases, parseCredits } from '../csv/cases'
import { parseStation } from '../osce/station'
import { checkLesson, parseLesson } from '../course/parse'
import { sanitizeSvg } from '../course/svg'
import { checkRxCase, parseDrug, parseRxCase } from '../rx/parse'
import type { Event } from '../domain/types'
import { eventFilePath, fromJsonl, mergeEvents, toJsonl } from '../events/log'
import type { Store } from '../store/db'
import { GitHub, SyncError } from './github'
import { NOTES_ROOT, noteFiles } from '../notes/model'
import { parseText, shaFromTextPath, TEXT_DIR } from '../notes/text'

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

type ShaCache = Record<string, { sha: string; problems: string[] }>

/**
 * Full pull. One request lists every file with its sha; only files whose sha changed since the last
 * sync are downloaded. Problems found in a file are remembered with its sha, so they keep showing.
 */
async function pull(store: Store, gh: GitHub) {
  const entries = await gh.treeEntries()
  const tree = new Map(entries.map((t) => [t.path, t.sha]))
  const old = await store.getShas()
  const shas: ShaCache = {}
  const problems: string[] = []
  const paths = (prefix: string, ext: string) => [...tree.keys()].filter((p) => p.startsWith(prefix) && p.toLowerCase().endsWith(ext)).sort()
  const unchanged = (path: string) => {
    const hit = old[path]
    if (hit && hit.sha === tree.get(path)) {
      shas[path] = hit
      problems.push(...hit.problems)
      return true
    }
    return false
  }
  const remember = (path: string, sha: string, found: string[]) => {
    shas[path] = { sha, problems: found }
    problems.push(...found)
  }
  const rowMsg = (path: string, e: { row: number; column?: string; message: string }) => `${path} row ${e.row}${e.column ? ` (${e.column})` : ''}: ${e.message}`

  // Questions
  const csvs = paths('questions/', '.csv')
  const local = await store.getQuestions()
  const parsedIds = new Set<string>()
  let pulledQuestions = 0
  for (const path of csvs) {
    if (unchanged(path)) {
      local.filter((q) => q.file === path).forEach((q) => parsedIds.add(q.id))
      continue
    }
    const taken = new Set([...local.filter((q) => q.file !== path).map((q) => q.id), ...parsedIds])
    let final: ParseResult | null = null
    let finalSha = tree.get(path)!
    const found: string[] = []
    for (let attempt = 0; attempt < 2 && !final; attempt++) {
      const file = await gh.get(path)
      if (!file) break
      finalSha = file.sha
      const r = parseBank(file.text, path, taken, Math.random, true)
      if (!r.questions.length && r.errors.length) {
        found.push(`${path}: ${r.errors[0].message} — kept the copy already on this device.`)
        break
      }
      if (r.assignedIds.length && !r.errors.length) {
        try {
          finalSha = await gh.put(path, serializeBank(r.questions), `questions: assign ids in ${path}`, file.sha)
        } catch (e) {
          if (e instanceof SyncError && e.kind === 'conflict' && attempt === 0) continue // re-read what the other device wrote
          if (!(e instanceof SyncError && e.kind === 'conflict')) throw e
        }
      }
      for (const err of r.errors) found.push(rowMsg(path, err))
      final = r
    }
    remember(path, finalSha, found)
    if (!final) continue
    for (const q of final.questions) parsedIds.add(q.id)
    await store.replaceFile(path, final.questions)
    pulledQuestions += final.questions.length
  }
  if (csvs.length) {
    const present = new Set(csvs)
    for (const stale of new Set(local.map((q) => q.file))) {
      if (stale.startsWith('questions/') && !present.has(stale)) await store.replaceFile(stale, [])
    }
  }

  // Case texts
  const caseFiles = paths('cases/', '.csv')
  for (const path of caseFiles) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const r = parseCases(file.text, path)
    remember(path, file.sha, r.errors.map((e) => rowMsg(path, e)))
    if (r.cases.length || !r.errors.length) await store.putCases(path, r.cases)
  }
  for (const stale of new Set((await store.getCases()).map((c) => c.file))) if (!caseFiles.includes(stale)) await store.putCases(stale, [])

  // Image credits
  if (tree.has('media/credits.csv') && !unchanged('media/credits.csv')) {
    const file = await gh.get('media/credits.csv')
    if (file) {
      const r = parseCredits(file.text)
      remember('media/credits.csv', file.sha, r.errors.map((e) => rowMsg('media/credits.csv', e)))
      await store.setCredits(r.credits)
    }
  }

  // Fix notes for the student's question reports
  if (tree.has(FIXES_PATH) && !unchanged(FIXES_PATH)) {
    const file = await gh.get(FIXES_PATH)
    if (file) {
      const fixes = parseFixes(file.text)
      const broken = file.text.trim() !== '{}' && !Object.keys(fixes).length
      remember(FIXES_PATH, file.sha, broken ? [`${FIXES_PATH}: no readable fix notes in it — reports show as open.`] : [])
      await store.setFixes(fixes)
    }
  }

  else if (!tree.has(FIXES_PATH)) await store.setFixes({})

  // OSCE stations
  const stationFiles = paths('osce/', '.json')
  for (const path of stationFiles) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const r = parseStation(file.text, path)
    if (!r.station) {
      remember(path, file.sha, [`${path}: ${r.errors.slice(0, 3).join('; ')} — station skipped.`])
      continue // keep any copy already on the device
    }
    remember(path, file.sha, [])
    await store.replaceStationFile(path, r.station)
  }
  for (const stale of new Set((await store.getStations()).map((s) => s.file))) if (!stationFiles.includes(stale)) await store.replaceStationFile(stale, null)

  // Course: diagrams first, so each changed lesson is checked against the drawings it uses. A changed drawing that
  // is invalid or breaks a lesson already on the device is kept out (the old copy stays) and reported.
  const courseLocal = await store.getCourse()
  const svgFiles = paths('course/diagrams/', '.svg')
  const diagramId = (path: string) => path.split('/').pop()!.replace(/\.svg$/, '')
  for (const path of svgFiles) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const id = diagramId(path)
    const trial = new Map(courseLocal.svgs)
    trial.set(id, file.text)
    const found = sanitizeSvg(file.text) ? courseLocal.lessons.filter((l) => l.diagrams.some((d) => d.id === id)).flatMap((l) => checkLesson(l, trial).filter((p) => p.includes(id))) : [`diagram ${id}: the drawing is not valid SVG`]
    if (found.length) {
      remember(path, 'retry', [`${path}: ${found.slice(0, 3).join('; ')} — kept the copy already on this device.`])
      continue
    }
    remember(path, file.sha, [])
    await store.putCourseFile(path, { svg: file.text })
    courseLocal.svgs.set(id, file.text)
  }
  const svgs = courseLocal.svgs
  const lessonFiles = paths('course/lessons/', '.json')
  for (const path of lessonFiles) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const r = parseLesson(file.text, path)
    const found = r.lesson ? checkLesson(r.lesson, svgs) : r.errors
    if (found.length) {
      // Not remembered as synced, so it is checked again next time (a missing diagram may arrive later).
      remember(path, 'retry', [`${path}: ${found.slice(0, 3).join('; ')} — lesson skipped.`])
      continue // keep any copy already on the device
    }
    remember(path, file.sha, [])
    await store.putCourseFile(path, { lesson: r.lesson! })
  }
  // Prescribe: drug cards first, so each changed case is checked against the cards it links to.
  const drugFiles = paths('rx/drugs/', '.json')
  const drugIds = new Set(courseLocal.drugs.filter((d) => drugFiles.includes(d.file)).map((d) => d.id))
  for (const path of drugFiles) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const r = parseDrug(file.text, path)
    if (!r.drug) {
      remember(path, file.sha, [`${path}: ${r.errors.slice(0, 3).join('; ')} — drug card skipped.`])
      continue
    }
    remember(path, file.sha, [])
    const old = courseLocal.drugs.find((x) => x.file === path)
    if (old) drugIds.delete(old.id)
    await store.putCourseFile(path, { drug: r.drug })
    drugIds.add(r.drug.id)
  }
  const rxFiles = paths('rx/cases/', '.json')
  for (const path of rxFiles) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const r = parseRxCase(file.text, path)
    const found = r.rxCase ? checkRxCase(r.rxCase, drugIds) : r.errors
    if (found.length) {
      remember(path, 'retry', [`${path}: ${found.slice(0, 3).join('; ')} — case skipped.`])
      continue
    }
    remember(path, file.sha, [])
    await store.putCourseFile(path, { rxCase: r.rxCase! })
  }
  // Cases already on the device whose drug card was removed or renamed keep working, but say so.
  for (const c of (await store.getCourse()).rxCases) {
    if (!rxFiles.includes(c.file)) continue
    const missing = checkRxCase(c, drugIds)
    if (missing.length) problems.push(`${c.file}: ${missing.slice(0, 3).join('; ')}`)
  }
  const courseNow = new Set([...svgFiles, ...lessonFiles, ...drugFiles, ...rxFiles])
  for (const stale of courseLocal.files) if (!courseNow.has(stale)) await store.putCourseFile(stale, null)

  // Images: only those something uses, only when changed
  const referenced = new Set<string>()
  for (const q of await store.getQuestions()) q.media.forEach((m) => referenced.add(m))
  for (const c of await store.getCases()) c.media.forEach((m) => referenced.add(m))
  for (const st of await store.getStations()) {
    st.media.forEach((m) => referenced.add(m))
    st.items.forEach((i) => i.media.forEach((m) => referenced.add(m)))
  }
  const cached = await store.mediaIndex()
  for (const path of referenced) {
    const sha = tree.get(path)
    if (!sha) {
      problems.push(`${path}: an image used in your bank isn't in the repository.`)
      continue
    }
    if (cached.get(path) === sha) continue
    try {
      await store.putMedia(path, sha, await gh.getRaw(path))
    } catch (e) {
      if (e instanceof SyncError && (e.kind === 'network' || e.kind === 'auth' || e.kind === 'rate')) throw e
      problems.push(`${path}: couldn't download (${(e as Error).message}) — will retry next sync.`)
    }
  }
  for (const path of cached.keys()) if (!referenced.has(path) || !tree.has(path)) await store.deleteMedia(path)

  // Study history from every device
  let pulledEvents = 0
  for (const path of paths('history/', '.jsonl')) {
    if (unchanged(path)) continue
    const file = await gh.get(path)
    if (!file) continue
    const evs = fromJsonl(file.text)
    await store.addEvents(evs, false)
    remember(path, file.sha, [])
    pulledEvents += evs.length
  }

  // Notes: the file list always; the PDFs themselves only for folders kept offline (others download when opened).
  const notes = entries.filter((e) => e.path.startsWith(NOTES_ROOT + '/'))
  await store.setNotesIndex(notes)
  const { offline } = await store.getNotesLocal()
  const have = await store.noteBlobShas()
  const live = new Set(notes.map((n) => n.sha))
  for (const n of noteFiles(notes)) {
    if (have.has(n.sha) || !offline.some((f) => n.path.startsWith(f + '/'))) continue
    try {
      await store.putNoteBlob(n.sha, await gh.getBlob(n.sha))
    } catch (e) {
      if (e instanceof SyncError && (e.kind === 'network' || e.kind === 'auth' || e.kind === 'rate')) throw e
      problems.push(`${n.path}: couldn't download for offline reading — will retry next sync.`)
    }
  }
  for (const sha of have.keys()) if (!live.has(sha)) await store.deleteNoteBlob(sha)
  // Extracted text for search: small files, pulled when changed, so every device can search offline.
  const textFiles = paths(TEXT_DIR + '/', '.json')
  const texts = await store.getNotesText()
  for (const path of textFiles) {
    const sha = shaFromTextPath(path)!
    if (unchanged(path) && texts[sha]) continue
    const file = await gh.get(path)
    if (!file) continue
    const pages = parseText(file.text)
    remember(path, file.sha, pages ? [] : [`${path}: couldn't read the saved text — search skips this note.`])
    if (pages) await store.setNoteText(sha, pages)
  }
  const keepText = new Set(textFiles.map((p) => shaFromTextPath(p)!))
  for (const sha of Object.keys(texts)) if (!keepText.has(sha)) await store.setNoteText(sha, null)

  await store.setShas(shas)
  await store.setSettings({ fileProblems: problems })
  return { pulledQuestions, pulledEvents }
}

export const FULL_SYNC_EVERY_MS = 10 * 60 * 1000
export const needsFullSync = (lastFullSync: string | undefined, now: Date) =>
  !lastFullSync || now.getTime() - new Date(lastFullSync).getTime() >= FULL_SYNC_EVERY_MS

/** full: also pull everything that changed (on launch, when back online, on "Sync now", or every 10 minutes). Otherwise only upload new answers. */
export async function sync(store: Store, gh: GitHub, now: Date, opts: { full?: boolean } = {}) {
  const full = opts.full ?? true
  const settings = await store.getSettings()
  try {
    if (!full) {
      const pushed = await push(store, gh, settings.device || 'device')
      await store.setSettings({ lastSync: now.toISOString(), lastSyncError: undefined })
      return { pulledQuestions: 0, pulledEvents: 0, pushed }
    }
    await gh.checkRepo()
    const pushed = await push(store, gh, settings.device || 'device')
    const { pulledQuestions, pulledEvents } = await pull(store, gh)
    await store.setSettings({ lastSync: now.toISOString(), lastFullSync: now.toISOString(), lastSyncError: undefined })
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
