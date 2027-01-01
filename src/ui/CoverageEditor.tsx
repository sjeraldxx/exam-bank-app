import { useState } from 'preact/hooks'
import { SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { matchSyllabus, type Coverage } from '../stats/examCoverage'

export const coverageText = (c?: Coverage) => {
  if (!c || (!c.subjects.length && !c.topics.length)) return 'Whole bank'
  const parts = [c.subjects.length ? `${c.subjects.length} subject${c.subjects.length === 1 ? '' : 's'}` : '', c.topics.length ? `${c.topics.length} topic${c.topics.length === 1 ? '' : 's'}` : ''].filter(Boolean)
  return parts.join(', ')
}

/** Subjects, bank topics and a pasted syllabus (matched to topics for confirming) for one exam. */
export function CoverageEditor({ label, value, topics, subjects, onChange }: { label: string; value?: Coverage; topics: string[]; subjects: SubjectCode[]; onChange: (c: Coverage) => void }) {
  const c: Coverage = value ?? { subjects: [], topics: [] }
  const [q, setQ] = useState('')
  const [paste, setPaste] = useState('')
  const [found, setFound] = useState<{ line: string; matches: string[] }[] | null>(null)
  const [ticked, setTicked] = useState<string[]>([])
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x])
  const stale = c.topics.filter((t) => !topics.includes(t))
  const shown = topics.filter((t) => c.topics.includes(t) || (q.trim() && t.toLowerCase().includes(q.trim().toLowerCase()))).slice(0, 60)
  const match = () => {
    const r = matchSyllabus(paste, topics)
    setFound(r)
    setTicked([...new Set(r.flatMap((x) => x.matches))])
  }
  return (
    <fieldset class="cov-editor" aria-label={`Coverage for ${label}`}>
      <p class="muted small-note">Leave everything empty to use the whole bank.</p>
      <p class="cov-h">Whole subjects</p>
      <div class="chips">
        {SUBJECT_CODES.filter((s) => subjects.includes(s)).map((s) => (
          <label key={s} class={c.subjects.includes(s) ? 'chip on' : 'chip'}>
            <input type="checkbox" checked={c.subjects.includes(s)} onChange={() => onChange({ ...c, subjects: toggle(c.subjects, s) })} />
            {SUBJECTS[s].name}
          </label>
        ))}
      </div>
      <p class="cov-h">Topics</p>
      <label class="field">Find a topic<input type="search" value={q} placeholder="e.g. plexus" onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></label>
      <div class="chips">
        {(q.trim() || c.topics.length ? shown : topics.slice(0, 24)).map((t) => (
          <label key={t} class={c.topics.includes(t) ? 'chip on' : 'chip'}>
            <input type="checkbox" checked={c.topics.includes(t)} onChange={() => onChange({ ...c, topics: toggle(c.topics, t) })} />
            {t}
          </label>
        ))}
      </div>
      {stale.length > 0 && (
        <div class="chips">
          {stale.map((t) => <label key={t} class="chip on"><input type="checkbox" checked onChange={() => onChange({ ...c, topics: c.topics.filter((x) => x !== t) })} />{t} (not in the bank now)</label>)}
        </div>
      )}
      <label class="field">Paste your syllabus or coverage list (one topic per line)
        <textarea rows={4} value={paste} onInput={(e) => setPaste((e.target as HTMLTextAreaElement).value)} />
      </label>
      <button class="btn ghost small" disabled={!paste.trim()} onClick={match}>Match to topics</button>
      {found && (
        <div class="cov-found">
          <ul class="chips" aria-label="Matches">
            {[...new Set(found.flatMap((x) => x.matches))].map((t) => (
              <li key={t}><label class={ticked.includes(t) ? 'chip on' : 'chip'}><input type="checkbox" checked={ticked.includes(t)} onChange={() => setTicked(toggle(ticked, t))} />{t}</label></li>
            ))}
          </ul>
          {found.filter((x) => !x.matches.length).map((x, i) => <p key={i} class="muted small-note">No match: {x.line}</p>)}
          <button class="btn primary small" disabled={!ticked.length} onClick={() => { onChange({ ...c, topics: [...new Set([...c.topics, ...ticked])] }); setFound(null); setPaste('') }}>Add ticked topics</button>
        </div>
      )}
    </fieldset>
  )
}
