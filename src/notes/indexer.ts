import type { Store } from '../store/db'
import type { Change, GitHub } from '../sync/github'
import { openPdf } from './pdf'
import { noteFiles, type NoteFile } from './model'
import { serializeText, textPath } from './text'

/** Text of every page. Returns null if the file can't be read as a PDF. */
export async function extractPages(data: ArrayBuffer): Promise<string[] | null> {
  try {
    const doc = await openPdf(data)
    try {
      const pages: string[] = []
      for (let n = 1; n <= doc.numPages; n++) pages.push(await doc.text(n))
      return pages
    } finally {
      doc.destroy()
    }
  } catch {
    return null
  }
}

/** The change that saves a note's text next to it in the repo. */
export const textChange = (sha: string, pages: string[]): Change => ({ path: textPath(sha), content: serializeText(pages) })

/** Notes that have no saved text yet (uploaded before search existed, or added on GitHub directly). */
export function unindexed(index: NoteFile[], texts: Record<string, string[]>): NoteFile[] {
  const seen = new Set<string>()
  return noteFiles(index).filter((f) => !texts[f.sha] && !seen.has(f.sha) && seen.add(f.sha))
}

/**
 * Extracts and saves the text of notes, in batched commits. Downloads PDFs that aren't on this device
 * (and keeps them). Calls progress(done, total) as it goes.
 */
export async function indexNotes(store: Store, gh: GitHub, files: NoteFile[], progress: (done: number, total: number) => void, batch = 10): Promise<number> {
  let saved = 0
  for (let i = 0; i < files.length; i += batch) {
    const changes: Change[] = []
    const found: [string, string[]][] = []
    for (const [j, f] of files.slice(i, i + batch).entries()) {
      progress(i + j, files.length)
      let blob = await store.getNoteBlob(f.sha)
      if (!blob) {
        blob = await gh.getBlob(f.sha)
        await store.putNoteBlob(f.sha, blob)
      }
      const pages = await extractPages(await blob.arrayBuffer())
      if (!pages) continue
      changes.push(textChange(f.sha, pages))
      found.push([f.sha, pages])
    }
    if (changes.length) await gh.commitChanges(`notes: save text of ${changes.length} note(s) for search`, changes)
    for (const [sha, pages] of found) await store.setNoteText(sha, pages)
    saved += found.length
  }
  progress(files.length, files.length)
  return saved
}
