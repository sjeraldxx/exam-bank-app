import { displayName, NOTES_ROOT, type NoteFile } from './model'

/** Extracted page text lives in a hidden folder, one small file per PDF, named by the PDF's content sha. */
export const TEXT_DIR = `${NOTES_ROOT}/.text`
export const textPath = (sha: string) => `${TEXT_DIR}/${sha}.json`
export const shaFromTextPath = (path: string) => (path.startsWith(TEXT_DIR + '/') && path.endsWith('.json') ? path.slice(TEXT_DIR.length + 1, -5) : null)

export interface NoteText { v: 1; pages: string[] }
export const serializeText = (pages: string[]) => JSON.stringify({ v: 1, pages } satisfies NoteText)
export function parseText(json: string): string[] | null {
  try {
    const x = JSON.parse(json)
    return Array.isArray(x?.pages) && x.pages.every((p: unknown) => typeof p === 'string') ? x.pages : null
  } catch {
    return null
  }
}

/** Git's blob sha for some bytes, so the text file can be named before the upload commits. */
export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const head = new TextEncoder().encode(`blob ${bytes.length}\u0000`)
  const all = new Uint8Array(head.length + bytes.length)
  all.set(head)
  all.set(bytes, head.length)
  const digest = await crypto.subtle.digest('SHA-1', all)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** A PDF with almost no text is probably scanned images. */
export const hasText = (pages: string[]) => pages.join('').replace(/\s/g, '').length >= 20 * Math.max(1, Math.min(pages.length, 5))

/** Lowercase and strip accents so "Pólipo" matches "polipo". Keeps length stable for highlighting. */
export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Search terms: quoted phrases stay together, other words are separate terms. */
export function terms(query: string): string[] {
  const out: string[] = []
  const re = /"([^"]+)"|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(query))) {
    const t = fold((m[1] ?? m[2]).trim())
    if (t.length >= 2 || /\d/.test(t)) out.push(t)
  }
  return out
}

function count(hay: string, needle: string): number {
  let n = 0
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) n++
  return n
}

/** Pages containing every term, with how often the terms occur. */
export function findInPages(pages: string[], query: string): { page: number; hits: number }[] {
  const ts = terms(query)
  if (!ts.length) return []
  const out: { page: number; hits: number }[] = []
  pages.forEach((p, i) => {
    const f = fold(p)
    if (!ts.every((t) => f.includes(t))) return
    out.push({ page: i + 1, hits: ts.reduce((a, t) => a + count(f, t), 0) })
  })
  return out
}

/** A short excerpt around the first term, with the term's position for bolding. */
export function snippet(text: string, query: string, radius = 70): { before: string; match: string; after: string } {
  const ts = terms(query)
  const f = fold(text)
  const at = ts.map((t) => ({ t, i: f.indexOf(t) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0]
  const clean = (s: string) => s.replace(/\s+/g, ' ')
  if (!at) return { before: clean(text.slice(0, radius * 2)), match: '', after: '' }
  const start = Math.max(0, at.i - radius)
  const end = Math.min(text.length, at.i + at.t.length + radius)
  return {
    before: (start > 0 ? '…' : '') + clean(text.slice(start, at.i)).trimStart(),
    match: text.slice(at.i, at.i + at.t.length),
    after: clean(text.slice(at.i + at.t.length, end)).trimEnd() + (end < text.length ? '…' : ''),
  }
}

export interface SearchHit { file: NoteFile; page: number; hits: number; snippet: ReturnType<typeof snippet> }

/**
 * Search every note with extracted text. A file name that contains the query counts too, on page 1.
 * Results are grouped per note (best page first) and notes ranked by total hits.
 */
export function searchNotes(files: NoteFile[], texts: Record<string, string[]>, query: string, maxPerNote = 3): { file: NoteFile; total: number; pages: SearchHit[] }[] {
  const ts = terms(query)
  if (!ts.length) return []
  const out: { file: NoteFile; total: number; pages: SearchHit[] }[] = []
  for (const file of files) {
    const pages = texts[file.sha]
    const nameHit = ts.every((t) => fold(displayName(file.path)).includes(t))
    const found = pages ? findInPages(pages, query) : []
    if (!found.length && !nameHit) continue
    const hits = found
      .sort((a, b) => b.hits - a.hits || a.page - b.page)
      .slice(0, maxPerNote)
      .map((f) => ({ file, page: f.page, hits: f.hits, snippet: snippet(pages![f.page - 1], query) }))
    const total = found.reduce((a, f) => a + f.hits, 0) + (nameHit ? 5 : 0)
    out.push({ file, total, pages: hits })
  }
  return out.sort((a, b) => b.total - a.total || a.file.path.localeCompare(b.file.path))
}
