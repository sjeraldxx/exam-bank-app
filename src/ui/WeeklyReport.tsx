import { useMemo, useState } from 'preact/hooks'
import { addDays } from '../domain/config'
import { newId } from '../events/log'
import { plannerState, weekStart } from '../planner/engine'
import { latestGoals, weeklyReport } from '../stats/weekly'
import { useApp } from './state'

const hrs = (min: number) => `${Math.round((min / 60) * 10) / 10} h`

/** This week (or last) against your weekly goals, with the goals editor. */
export function WeeklyReport() {
  const { data, record, now } = useApp()
  const d = data!
  const thisMonday = weekStart(d.today)
  const [monday, setMonday] = useState(thisMonday)
  const goals = latestGoals(d.events)
  const [q, setQ] = useState(String(goals.questionsPerWeek || ''))
  const [h, setH] = useState(String(goals.studyHoursPerWeek || ''))
  const [editing, setEditing] = useState(false)
  const s = useMemo(() => plannerState(d.events), [d.events])
  const r = useMemo(() => weeklyReport(d.events, s, monday), [d.events, s, monday])
  const save = async () => {
    const questionsPerWeek = Math.max(0, Math.round(Number(q) || 0))
    const studyHoursPerWeek = Math.max(0, Math.round((Number(h) || 0) * 2) / 2)
    await record([{ kind: 'goals', id: newId(), at: now().toISOString(), device: d.settings.device, questionsPerWeek, studyHoursPerWeek }])
    setEditing(false)
  }
  const pct = (a: number, b: number) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0)
  const isThis = monday === thisMonday
  return (
    <div class="card weekly">
      <div class="row" style={{ marginTop: 0 }}>
        <button class="ghost small" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}>‹</button>
        <h3 style={{ margin: 0 }}>{isThis ? 'This week' : monday === addDays(thisMonday, -7) ? 'Last week' : `Week of ${monday}`}</h3>
        <button class="ghost small" aria-label="Next week" disabled={isThis} onClick={() => setMonday(addDays(monday, 7))}>›</button>
      </div>
      <ul class="weekly-list">
        <li>
          <b>{r.answered}</b> {goals.questionsPerWeek ? `of ${goals.questionsPerWeek} questions` : 'questions'}
          {r.answered > 0 && ` · ${Math.round((r.correct / r.answered) * 100)}% correct · ${r.newQuestions} new`}
          {goals.questionsPerWeek > 0 && <progress max={100} value={pct(r.answered, goals.questionsPerWeek)} aria-label="Questions goal" />}
        </li>
        <li>
          <b>{hrs(r.studyDoneMin)}</b> studied of {hrs(r.studyPlannedMin)} planned{goals.studyHoursPerWeek ? ` (goal ${goals.studyHoursPerWeek} h)` : ''}
          {goals.studyHoursPerWeek > 0 && <progress max={100} value={pct(r.studyDoneMin, goals.studyHoursPerWeek * 60)} aria-label="Study hours goal" />}
        </li>
        <li><b>{r.lessons}</b> lesson{r.lessons === 1 ? '' : 's'} finished · <b>{r.recalls}</b> recall cards · <b>{r.rxCases}</b> Prescribe cases · <b>{r.teachbacks}</b> teach-backs</li>
      </ul>
      <p class="muted small">Study hours count planner blocks you marked done (partly done counts half).</p>
      {!editing ? (
        <button class="ghost small" onClick={() => setEditing(true)}>{goals.questionsPerWeek || goals.studyHoursPerWeek ? 'Change weekly goals' : 'Set weekly goals'}</button>
      ) : null}
      {editing && (
        <div class="row">
          <label class="field">Questions per week<input type="number" min={0} inputMode="numeric" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></label>
          <label class="field">Study hours per week<input type="number" min={0} step={0.5} inputMode="decimal" value={h} onInput={(e) => setH((e.target as HTMLInputElement).value)} /></label>
          <button class="primary small" onClick={() => void save()}>Save goals</button>
        </div>
      )}
    </div>
  )
}
