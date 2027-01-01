import { useState } from 'preact/hooks'
import { parseLocalDate, SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { dayPlan, makeRoom, shiftEdits } from '../planner/engine'
import { clock, fromMin, toMin, type Category } from '../planner/types'
import type { usePlanner } from './Calendar'

type P = ReturnType<typeof usePlanner>

/** The kinds of activity you can add, in plain words, and the category each one uses. */
export const ACTIVITY_KINDS: { label: string; category: Category }[] = [
  { label: 'Study', category: 'review' },
  { label: 'School', category: 'class' },
  { label: 'Errand or chore', category: 'chore' },
  { label: 'Personal', category: 'leisure' },
  { label: 'Rest', category: 'free' },
]

export const REMIND_CHOICES: { label: string; min: number | undefined }[] = [
  { label: 'No reminder', min: undefined }, { label: 'When it starts', min: 0 }, { label: '10 minutes before', min: 10 },
  { label: '30 minutes before', min: 30 }, { label: '1 hour before', min: 60 },
]
const dayName = (d: string) => parseLocalDate(d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })

const ok = (t: string) => /^\d\d:\d\d$/.test(t)
const roundUp = (m: number) => Math.min(23 * 60, Math.ceil(m / 15) * 15)

/**
 * Add something to a day. Shows which study and free-time blocks will move to make room (and any class or meal it
 * overlaps) before anything is saved, so the day never changes by surprise.
 */
export function AddActivity({ p, date: initial, onDone, startAt, fixedDate = false }: { p: P; date: string; onDone: (msg?: string) => void; startAt?: number; fixedDate?: boolean }) {
  const [date, setDate] = useState(initial)
  const first = startAt ?? (initial === p.today ? roundUp(p.nowMin() + 15) : 9 * 60)
  const [remind, setRemind] = useState(2)
  const [title, setTitle] = useState('')
  const [start, setStart] = useState(fromMin(first))
  const [end, setEnd] = useState(fromMin(Math.min(first + 60, 23 * 60 + 45)))
  const [kind, setKind] = useState(0)
  const [subject, setSubject] = useState<SubjectCode | ''>('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const category = ACTIVITY_KINDS[kind].category
  const s = ok(start) ? toMin(start) : 0
  const e = ok(end) ? (end === '00:00' ? 1440 : toMin(end)) : 0
  const valid = title.trim().length > 0 && ok(start) && ok(end) && e > s && /^\d{4}-\d{2}-\d{2}$/.test(date)
  const plan = valid ? makeRoom(dayPlan(p.s, date).blocks, s, e) : { shifts: [], conflicts: [] }
  const alert = REMIND_CHOICES[remind].min
  const item = { date, title: title.trim(), start, end: end === '00:00' ? '24:00' : end, category, ...(category === 'review' && subject ? { subject } : {}), ...(alert !== undefined ? { alert } : {}) }
  
  const save = async (withMoves: boolean) => {
    setBusy(true)
    await p.addItem(item, withMoves ? shiftEdits(plan, date) : [])
    onDone(date === initial ? undefined : `Added “${item.title}” to ${dayName(date)}. It will be in that day's schedule${alert !== undefined ? ' and remind you' : ''}.`)
  }
  const next = () => {
    if (!valid) return
    if (!plan.shifts.length && !plan.conflicts.length) void save(false)
    else setPreview(true)
  }

  if (preview) {
    return (
      <div class="add-activity card" role="group" aria-label="Make room">
        <h3>Make room for “{item.title}”</h3>
        <p class="muted">{dayName(date)}, {clock(s)} – {clock(e)}</p>
        {plan.shifts.length > 0 && (
          <>
            <p>These will move for this day only:</p>
            <ul class="moves">
              {plan.shifts.map((x) => (
                <li key={x.ref}>
                  <strong>{x.title}</strong>{' '}
                  {x.to ? <span>{clock(x.from[0])} → {clock(x.to[0])} – {clock(x.to[1])}{x.to[1] - x.to[0] < x.from[1] - x.from[0] ? ' (shorter)' : ''}</span> : <span class="miss-text">taken off today (no room left)</span>}
                </li>
              ))}
            </ul>
          </>
        )}
        {plan.conflicts.length > 0 && (
          <p class="notice">It overlaps {plan.conflicts.map((b) => `${b.title} (${clock(b.start)})`).join(', ')}. Those stay where they are, so check the time.</p>
        )}
        <div class="row tight">
          {plan.shifts.length > 0 && <button class="btn primary small" disabled={busy} onClick={() => void save(true)}>Add and move these</button>}
          <button class={plan.shifts.length ? 'btn ghost small' : 'btn primary small'} disabled={busy} onClick={() => void save(false)}>{plan.shifts.length ? 'Add, move nothing' : 'Add anyway'}</button>
          <button class="btn ghost small" onClick={() => setPreview(false)}>Back</button>
        </div>
      </div>
    )
  }

  return (
    <form class="add-activity card" aria-label="Add an activity" onSubmit={(ev) => { ev.preventDefault(); next() }}>
      <h3>Add an activity</h3>
      <label class="field">What is it?<input type="text" value={title} placeholder="e.g. Group study, buy supplies, dentist" onInput={(ev) => setTitle((ev.target as HTMLInputElement).value)} /></label>
      {!fixedDate && <label class="field date-field">Day<input type="date" value={date} min={p.today} onInput={(ev) => setDate((ev.target as HTMLInputElement).value)} /></label>}
      <div class="time-edit">
        <label class="field">From<input type="time" value={start} onInput={(ev) => setStart((ev.target as HTMLInputElement).value)} /></label>
        <label class="field">To<input type="time" value={end} onInput={(ev) => setEnd((ev.target as HTMLInputElement).value)} /></label>
      </div>
      <div class="seg" role="radiogroup" aria-label="Kind of activity">
        {ACTIVITY_KINDS.map((k, i) => (
          <label key={k.label} class={kind === i ? 'on' : ''}>
            <input type="radio" name={`kind-${date}`} checked={kind === i} onChange={() => setKind(i)} />{k.label}
          </label>
        ))}
      </div>
      {category === 'review' && (
        <label class="field">Subject (optional)
          <select value={subject} onChange={(ev) => setSubject((ev.target as HTMLSelectElement).value as SubjectCode | '')}>
            <option value="">None</option>
            {SUBJECT_CODES.map((c) => <option key={c} value={c}>{SUBJECTS[c].name}</option>)}
          </select>
        </label>
      )}
      <label class="field">Remind me
        <select value={remind} onChange={(ev) => setRemind(Number((ev.target as HTMLSelectElement).value))}>
          {REMIND_CHOICES.map((c, i) => <option key={c.label} value={i}>{c.label}</option>)}
        </select>
      </label>
      {ok(start) && ok(end) && e <= s && <p class="miss-text small-note">The end time must be after the start.</p>}
      <div class="row tight">
        <button type="submit" class="btn primary small" disabled={!valid}>Add to the day</button>
        <button type="button" class="btn ghost small" onClick={() => onDone()}>Cancel</button>
      </div>
    </form>
  )
}
