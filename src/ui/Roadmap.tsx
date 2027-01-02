import { useState } from 'preact/hooks'
import { parseLocalDate } from '../domain/config'
import type { Event, Milestone, RoadmapEvent } from '../domain/types'
import { newId } from '../events/log'
import { examDates } from '../stats/plan'
import { useApp, type Route } from './state'

const TOOLS: Record<string, { route: Route; label: string }> = {
  exam: { route: 'setup', label: 'Practice questions' },
  y3: { route: 'course', label: 'Courses' },
  clerk: { route: 'prescribe', label: 'Prescribe cases' },
  ple: { route: 'mock', label: 'Mock board exam' },
}

/** Estimates from your year level; meant to be edited to your school's dates. */
const daysBetween = (a: string, b: string) => Math.round((parseLocalDate(b).getTime() - parseLocalDate(a).getTime()) / 86400000)

export function suggestedMilestones(events: Event[], today: string): Milestone[] {
  const next = examDates(events).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0]
  return [
    ...(next ? [{ id: 'exam', title: next.label, date: next.date, focus: 'Clear due reviews and cover every subject on the exam.' }] : []),
    { id: 'y3', title: 'Start of 3rd year', date: '2027-08-01', estimate: true, focus: 'Anatomy to confidence before surgery; clinical reasoning with case sets.' },
    { id: 'clerk', title: 'Start of clerkship (4th year)', date: '2028-08-01', estimate: true, focus: 'Drug choice and doses for common cases; OSCE stations.' },
    { id: 'ple', title: 'Physician Licensure Exam (PLE)', date: '2030-03-01', estimate: true, focus: 'Timed mock boards across all 12 subjects.' },
  ]
}

export function Roadmap() {
  const { data, record, now, go } = useApp()
  const d = data!
  const saved = d.events.filter((e): e is RoadmapEvent => e.kind === 'roadmap').sort((a, b) => a.at.localeCompare(b.at)).pop()
  const [rows, setRows] = useState<Milestone[]>(saved?.milestones ?? suggestedMilestones(d.events, d.today))
  const [msg, setMsg] = useState<string | null>(null)
  const [editing, setEditing] = useState(!saved)
  const shown = editing ? rows : (saved?.milestones ?? rows)
  const set = (i: number, p: Partial<Milestone>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const valid = rows.filter((r) => r.title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
  const save = async () => {
    if (valid.length < rows.length) return setMsg('Each milestone needs a name and a date. Fill them in or remove the empty ones.')
    await record([{ kind: 'roadmap', id: newId(), at: now().toISOString(), device: d.settings.device, milestones: valid.map((r) => ({ ...r, title: r.title.trim(), focus: r.focus.trim() })) }])
    setRows(valid)
    setEditing(false)
    setMsg('Saved.')
  }
  return (
    <div class="card roadmap">
      <h3>Road to the PLE</h3>
      {editing && <p class="muted">Suggested dates are estimates from your year level. Change them to your school's calendar, then save.</p>}
      {!editing && (
        <ol class="timeline">
          {shown.map((r) => {
            const left = daysBetween(d.today, r.date)
            const tool = TOOLS[r.id]
            return (
              <li key={r.id} class={left < 0 ? 'past' : ''}>
                <div class="tl-head"><b>{r.title}</b><span class="muted small">{left < 0 ? 'Passed' : left === 0 ? 'Today' : `${left} day${left === 1 ? '' : 's'} left`}{r.estimate ? ' · estimated date' : ''}</span></div>
                {r.focus && <p class="small">{r.focus}</p>}
                {tool && left >= 0 && <button class="linkbtn small" onClick={() => go(tool.route)}>{tool.label}</button>}
              </li>
            )
          })}
        </ol>
      )}
      {!editing && <div class="row"><button class="ghost small" onClick={() => { setRows(shown); setEditing(true); setMsg(null) }}>Edit milestones</button></div>}
      {editing && (
        <>
          <ol class="milestones">
            {rows.map((r, i) => (
              <li key={r.id}>
                <label class="field">Milestone<input type="text" value={r.title} onInput={(e) => set(i, { title: (e.target as HTMLInputElement).value })} /></label>
                <label class="field">Milestone date<input type="date" value={r.date} onInput={(e) => set(i, { date: (e.target as HTMLInputElement).value, estimate: false })} /></label>
                <label class="field">Focus<input type="text" value={r.focus} onInput={(e) => set(i, { focus: (e.target as HTMLInputElement).value })} /></label>
                <button class="linkbtn small" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>
              </li>
            ))}
          </ol>
          <div class="row">
            <button class="ghost small" onClick={() => setRows([...rows, { id: newId(), title: '', date: '', focus: '' }])}>Add a milestone</button>
            {saved && <button class="ghost small" onClick={() => { setEditing(false); setMsg(null) }}>Cancel</button>}
            <button class="btn primary" onClick={() => void save()}>Save roadmap</button>
          </div>
        </>
      )}
      {msg && <p class="muted" role="status">{msg}</p>}
    </div>
  )
}
