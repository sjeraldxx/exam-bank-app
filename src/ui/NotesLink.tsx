import { useState } from 'preact/hooks'
import type { Question } from '../domain/types'
import { newId } from '../events/log'
import { displayName, isPdf, type NoteFile } from '../notes/model'
import { searchNotes } from '../notes/text'
import { Icon } from './Icon'
import { useApp } from './state'

const STOP = new Set(['the', 'and', 'of', 'a', 'an', 'to', 'in', 'on', 'for', 'with', 'is', 'are', 'by', 'or', 'its', 'from'])
/** Searches to try, best first: the correct option's longest words, then the topic's. Generic options ("All of the above") are skipped. */
export function noteQueries(q: Question): string[] {
  const generic = /^(all|none|both|neither) of (the )?(above|these|them)/i
  const key = (s: string) => generic.test(s.trim()) ? '' : s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).sort((a, b) => b.length - a.length).slice(0, 3).join(' ')
  return [...new Set([key(q.options[q.answer] ?? ''), key(q.topic)].filter(Boolean))]
}

interface Hit { file: NoteFile; page: number; query: string; before: string; match: string; after: string }

/** "Find in my notes": the pages of the student's own notes that cover a question, to open or to check it against. */
export function NotesLink({ q }: { q: Question }) {
  const { store, data, record, now, setOpenNote, go, route } = useApp()
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const find = async () => {
    const [index, texts] = await Promise.all([store.getNotesIndex(), store.getNotesText()])
    const files = index.filter((f) => isPdf(f.path))
    const out: Hit[] = []
    for (const query of noteQueries(q)) {
      for (const r of searchNotes(files, texts, query, 2)) for (const p of r.pages) {
        if (!out.some((h) => h.file.sha === p.file.sha && h.page === p.page)) out.push({ file: p.file, page: p.page, query, ...p.snippet })
      }
      if (out.length >= 3) break
    }
    setHits(out.slice(0, 5))
  }
  const checkAgainst = async (h: Hit) => {
    await record([{ kind: 'verify', id: newId(), at: now().toISOString(), device: data!.settings.device, qid: q.id, verified: true, source: { path: h.file.path, page: h.page } }])
    setMsg(`Marked as checked against ${displayName(h.file.path)}, page ${h.page}.`)
  }
  if (!hits) return <button class="btn ghost small" onClick={() => void find()}><Icon name="notes" size={18} />Find in my notes</button>
  return (
    <div class="notes-link">
      {!hits.length ? <p class="muted">No pages in your notes mention this yet. Notes become searchable from the Notes tab.</p> : (
        <ul aria-label="Pages in your notes">
          {hits.map((h) => (
            <li key={h.file.sha + h.page}>
              <button class="linkbtn" aria-label={`${displayName(h.file.path)}, page ${h.page}`} onClick={() => { setOpenNote({ path: h.file.path, sha: h.file.sha, page: h.page, query: h.query, back: route === 'quiz' ? 'quiz' : 'bank' }); go('note') }}>
                <strong>{displayName(h.file.path)}</strong>, page {h.page}
              </button>
              <p class="small-note">…{h.before}<mark>{h.match}</mark>{h.after}…</p>
              <button class="btn ghost small" aria-label={`Checked against ${displayName(h.file.path)}, page ${h.page}`} onClick={() => void checkAgainst(h)}><Icon name="check" size={16} />Checked against this page</button>
            </li>
          ))}
        </ul>
      )}
      {msg && <p class="good" role="status">{msg}</p>}
    </div>
  )
}
