import { useState } from 'preact/hooks'
import type { ExamDate } from '../domain/types'
import { newId } from '../events/log'
import { dayPlan, examDates, REVIEW_DAYS } from '../stats/plan'
import { Icon } from './Icon'
import { startPlanRound } from './planSession'
import { useApp } from './state'

const SUGGESTED = ['Comprehensive exam', 'Physician Licensure Exam (PLE)']

export function daysText(n: number): string {
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  return `in ${n} days`
}

export function Plan() {
  const app = useApp()
  const { data, record, now, go } = app
  const d = data!
  const saved = examDates(d.events)
  const [rows, setRows] = useState<ExamDate[]>(saved.length ? saved : [{ label: SUGGESTED[0], date: '' }])
  const [msg, setMsg] = useState<string | null>(null)
  const plan = dayPlan(d.bank, d.events, d.due, d.today)

  const set = (i: number, p: Partial<ExamDate>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const valid = rows.filter((r) => r.label.trim() && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
  const save = async () => {
    await record([{ kind: 'plan', id: newId(), at: now().toISOString(), device: d.settings.device, exams: valid.map((r) => ({ label: r.label.trim(), date: r.date })) }])
    setMsg('Saved. Your countdown and daily plan are on the Study page.')
  }

  return (
    <section class="plan">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => go('home')}><Icon name="back" /></button>
        <h2>Exam dates and daily plan</h2>
      </div>

      <div class="card">
        <h3>Your exam dates</h3>
        <ul class="exam-rows">
          {rows.map((r, i) => (
            <li key={i}>
              <label class="field">
                Exam
                <input type="text" value={r.label} list="exam-names" onInput={(e) => set(i, { label: (e.target as HTMLInputElement).value })} />
              </label>
              <label class="field">
                Date
                <input type="date" value={r.date} min={d.today} onInput={(e) => set(i, { date: (e.target as HTMLInputElement).value })} />
              </label>
              <button class="iconbtn" aria-label={`Remove ${r.label || 'exam'}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Icon name="close" /></button>
            </li>
          ))}
        </ul>
        <datalist id="exam-names">{SUGGESTED.map((s) => <option key={s} value={s} />)}</datalist>
        <div class="row">
          <button class="ghost small" onClick={() => setRows([...rows, { label: rows.length ? SUGGESTED[1] : SUGGESTED[0], date: '' }])}><Icon name="plus" size={18} />Add an exam</button>
          <button class="btn primary" onClick={() => void save()}>Save dates</button>
        </div>
        {msg && <p class="muted" role="status">{msg}</p>}
      </div>

      {plan ? (
        <div class="card">
          <h3>{plan.exam.label} {daysText(plan.exam.daysLeft)}</h3>
          {plan.phase === 'learn' && <p>Today: clear your <strong>{plan.due}</strong> due review{plan.due === 1 ? '' : 's'} and see <strong>{plan.newTarget}</strong> new questions ({plan.newDone} done). At this pace you will have seen all {plan.unseen + plan.newDone} remaining questions with {REVIEW_DAYS} days left for review.</p>}
          {plan.phase === 'review' && <p>You're in the last {REVIEW_DAYS} days. No new questions now: clear due reviews, work on weak spots, and take timed mock blocks.</p>}
          {plan.phase === 'exam_day' && <p>Exam day. Rest, eat, and trust your preparation.</p>}
          <p class="muted small-note">New questions lean toward the subjects where your estimated score and coverage are lowest.</p>
          {plan.phase !== 'exam_day' && <button class="btn primary" onClick={() => startPlanRound(app) || setMsg('Nothing left to study today. Well done.')}>Start today's plan</button>}
        </div>
      ) : saved.length > 0 && <p class="muted">All your saved exam dates have passed. Add your next one above.</p>}
    </section>
  )
}
