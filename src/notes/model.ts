import type { Change } from '../sync/github'

/** Notes live under this folder in the data repo. */
export const NOTES_ROOT = 'notes'
/** Git can't store empty folders, so a new folder holds this empty marker file. */
export const KEEP = '.keep'
/** Extracted text and other app files are kept in hidden folders (stage 2). */
const HIDDEN = /(^|\/)\./

export interface NoteFile { path: string; sha: string; size: number }
export interface FolderEntry { path: string; name: string; files: number; size: number }
export interface Listing { folders: FolderEntry[]; files: NoteFile[] }

export const isPdf = (path: string) => path.toLowerCase().endsWith('.pdf')

/** Note files (PDFs) from the repo's file list. */
export function noteFiles(entries: NoteFile[]): NoteFile[] {
  return entries.filter((e) => e.path.startsWith(NOTES_ROOT + '/') && isPdf(e.path) && !HIDDEN.test(e.path.slice(NOTES_ROOT.length + 1)))
}

/** Every folder that exists, from file paths and .keep markers. */
export function allFolders(entries: NoteFile[]): string[] {
  const out = new Set<string>([NOTES_ROOT])
  for (const e of entries) {
    if (!e.path.startsWith(NOTES_ROOT + '/')) continue
    const rel = e.path.slice(NOTES_ROOT.length + 1)
    if (HIDDEN.test(rel) && !rel.endsWith('/' + KEEP) && rel !== KEEP) continue
    const parts = e.path.split('/')
    for (let i = 2; i < parts.length; i++) out.add(parts.slice(0, i).join('/'))
  }
  return [...out].sort()
}

export const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
export const baseName = (path: string) => path.split('/').pop() ?? path
/** What to show for a file: its name without .pdf. */
export const displayName = (path: string) => baseName(path).replace(/\.pdf$/i, '')

export function listFolder(entries: NoteFile[], folder: string): Listing {
  const files = noteFiles(entries)
  const folders = allFolders(entries)
    .filter((f) => parentOf(f) === folder)
    .map((path) => {
      const inside = files.filter((x) => x.path.startsWith(path + '/'))
      return { path, name: baseName(path), files: inside.length, size: inside.reduce((a, x) => a + x.size, 0) }
    })
  return { folders, files: files.filter((f) => parentOf(f.path) === folder) }
}

/** Why a name can't be used, or null if it's fine. */
export function nameProblem(name: string): string | null {
  const n = name.trim()
  if (!n) return 'Type a name.'
  if (n.startsWith('.')) return "Names can't start with a dot."
  if (/[/\\]/.test(n)) return "Names can't contain / or \\."
  if (/[<>:"|?*\u0000-\u001f]/.test(n)) return 'Remove special characters like : * ? " < > |.'
  if (n.length > 120) return 'Keep names under 120 characters.'
  return null
}

const taken = (entries: NoteFile[], path: string) => {
  const p = path.toLowerCase()
  return entries.some((e) => e.path.toLowerCase() === p || e.path.toLowerCase().startsWith(p + '/'))
}

/** A free path for a file in a folder: "Name.pdf", then "Name (2).pdf", … */
export function freePath(entries: NoteFile[], folder: string, fileName: string): string {
  const clean = fileName.trim().replace(/[/\\<>:"|?*\u0000-\u001f]/g, '-').replace(/^\.+/, '') || 'Untitled.pdf'
  const stem = clean.replace(/\.pdf$/i, '')
  let path = `${folder}/${stem}.pdf`
  for (let i = 2; taken(entries, path); i++) path = `${folder}/${stem} (${i}).pdf`
  return path
}

/** New folder: an empty .keep marker inside it. */
export function newFolderPlan(entries: NoteFile[], parent: string, name: string): { path: string; changes: Change[] } | { error: string } {
  const err = nameProblem(name)
  if (err) return { error: err }
  const path = `${parent}/${name.trim()}`
  if (taken(entries, path)) return { error: 'Something with that name is already here.' }
  return { path, changes: [{ path: `${path}/${KEEP}`, content: '' }] }
}

/** Everything at or under a path (a file, or a folder and its contents, markers included). */
const under = (entries: NoteFile[], path: string) => entries.filter((e) => e.path === path || e.path.startsWith(path + '/'))

/** Moves a file or folder to a new path, reusing the stored files. */
function relocate(entries: NoteFile[], from: string, to: string): Change[] {
  const moving = under(entries, from)
  return [
    ...moving.map((e) => ({ path: to + e.path.slice(from.length), sha: e.sha })),
    ...moving.map((e) => ({ path: e.path, sha: null })),
  ]
}

export function renamePlan(entries: NoteFile[], from: string, newName: string): { path: string; changes: Change[] } | { error: string } {
  const err = nameProblem(newName)
  if (err) return { error: err }
  const isFile = entries.some((e) => e.path === from)
  const name = newName.trim().replace(/\.pdf$/i, '') + (isFile ? '.pdf' : '')
  const to = `${parentOf(from)}/${name}`
  if (to === from) return { path: from, changes: [] }
  // A case-only rename ("anatomy" → "Anatomy") is allowed; anything else must be free.
  if (to.toLowerCase() !== from.toLowerCase() && taken(entries, to)) return { error: 'Something with that name is already here.' }
  return { path: to, changes: relocate(entries, from, to) }
}

export function movePlan(entries: NoteFile[], from: string, toFolder: string): { path: string; changes: Change[] } | { error: string } {
  if (toFolder === parentOf(from)) return { path: from, changes: [] }
  if (toFolder === from || toFolder.startsWith(from + '/')) return { error: "A folder can't go inside itself." }
  const to = `${toFolder}/${baseName(from)}`
  if (taken(entries, to)) return { error: `${toFolder === NOTES_ROOT ? 'Notes' : baseName(toFolder)} already has something called ${displayName(from)}.` }
  return { path: to, changes: relocate(entries, from, to) }
}

export function deletePlan(entries: NoteFile[], path: string): Change[] {
  const gone: Change[] = under(entries, path).map((e) => ({ path: e.path, sha: null }))
  // Keep the parent folder visible if this was the last thing in it.
  const parent = parentOf(path)
  if (parent !== NOTES_ROOT && under(entries, parent).length === gone.length) gone.push({ path: `${parent}/${KEEP}`, content: '' })
  return gone
}

/** Applies a committed plan to the local file list, so the screen updates without a full sync. */
export function applyChanges(entries: NoteFile[], changes: Change[], shas: Map<string, string>, sizes: Map<string, number> = new Map()): NoteFile[] {
  const bySha = new Map(entries.map((e) => [e.sha, e.size]))
  const out = new Map(entries.map((e) => [e.path, e]))
  for (const c of changes) if ('sha' in c && c.sha === null) out.delete(c.path)
  for (const c of changes) {
    if ('sha' in c && c.sha === null) continue
    const sha = 'sha' in c ? c.sha : shas.get(c.path)
    if (!sha) continue
    const size = 'content' in c ? (typeof c.content === 'string' ? c.content.length : c.content.length) : (bySha.get(sha) ?? sizes.get(c.path) ?? 0)
    out.set(c.path, { path: c.path, sha, size })
  }
  return [...out.values()].sort((a, b) => a.path.localeCompare(b.path))
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

/** Repo size where GitHub starts to feel slow, and where it's worth cleaning up. */
export const REPO_WARN = 1024 * 1024 * 1024
export const REPO_HIGH = 2 * 1024 * 1024 * 1024
