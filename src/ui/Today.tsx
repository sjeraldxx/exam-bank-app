import { pickCourse } from '../course/courses'
import { nextCoverage } from '../stats/examCoverage'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { courseOrder, lessonProgress, nextLesson } from '../course/progress'
import { startSession } from '../session/engine'
import { selectQuestions } from '../session/select'
import { dayPlan, pickNew } from '../stats/plan'
import { readiness } from '../stats/readiness'
import { newPool } from '../today/pool'
import { buildToday, lineDone, todayCounts, TODAY_MINUTES, type TodayCounts, type TodayLine, type TodayMinutes } from '../today/build'
import { Icon } from './Icon'
import { useApp, type AppCtx } from './state'

const KEY = 'today-v1'
/** When no exam date is set, a day's share of new questions. */
export const NEW_WITHOUT_EXAM = 10

interface Stored { date: string; minutes: TodayMinutes; lines: TodayLine[]; base: TodayCounts }

function load(today: string): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null
    return s && s.date === today && Array.isArray(s.lines) && s.base ? s : null
  } catch { return null }
}
function save(s: Stored | null) {
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY) } catch { /* storage unavailable: the list lasts this visit */ }
}


function newLeft(app: AppCtx, counts: TodayCounts): number {
  const d = app.data!
  const plan = dayPlan(d.bank, d.events, d.due, d.today)
  const seen = new Set<string>()
  for (const e of d.events) if (e.kind === 'attempt') seen.add(e.qid)
  const unseen = newPool(app.data!).filter((q) => !seen.has(q.id)).length
  const want = plan ? (plan.phase === 'learn' ? plan.newTarget - plan.newDone : 0) : NEW_WITHOUT_EXAM - counts.new
  return Math.max(0, Math.min(want, unseen))
}

const label = (l: TodayLine) =>
  l.kind === 'reviews' ? `${l.target} due review${l.target === 1 ? '' : 's'}`
    : l.kind === 'recall' ? `${l.target} course recall card${l.target === 1 ? '' : 's'}`
      : l.kind === 'new' ? `${l.target} new question${l.target === 1 ? '' : 's'}`
        : `Lesson: ${l.title}`

export function TodayCard() {
  const app = useApp()
  const d = app.data!
  const [kept, setStored] = useState<Stored | null>(() => load(d.today))
  // A new day (the app left open past midnight) starts with the minute chooser again.
  useEffect(() => setStored(load(d.today)), [d.today])
  const stored = kept?.date === d.today ? kept : null
  const counts = useMemo(() => todayCounts(d.events, d.today), [d.events, d.today])
  const [msg, setMsg] = useState<string | null>(null)

  const choose = (minutes: TodayMinutes) => {
    const lessons = [...d.lessons].sort(courseOrder)
    const done = lessonProgress(d.events).done
    const course = pickCourse(lessons, d.events, nextCoverage(d.events, d.today)?.coverage)
    const next = nextLesson(lessons.filter((x) => x.course === course), done) ?? nextLesson(lessons, done)
    const lines = buildToday({ minutes, due: d.due.length, recallDue: d.recallDue.length, newLeft: newLeft(app, counts), lesson: next ? { id: next.id, title: next.title, minutes: next.minutes } : undefined })
    const s = { date: d.today, minutes, lines, base: counts }
    save(s); setStored(s)
  }

  const open = (l: TodayLine) => {
    setMsg(null)
    if (l.kind === 'recall') { app.setCourseNav({ recall: d.recallDue.slice(0, l.target) }); app.go('courserecall'); return }
    if (l.kind === 'lesson') { app.setCourseNav({ lessonId: l.lessonId, course: d.lessons.find((x) => x.id === l.lessonId)?.course }); app.go('lesson'); return }
    const t = app.now()
    const left = Math.max(1, l.target - (counts[l.kind] - stored!.base[l.kind]))
    const ctx = { schedule: d.schedule, weakTopics: d.weakTopics, now: t, rand: app.rand, hasMedia: (p: string) => d.media.has(p), caseMedia: (id: string) => d.cases.get(id)?.media ?? [] }
    const questions = l.kind === 'reviews' ? selectQuestions(d.bank, { kind: 'due' }, left, ctx) : pickNew(newPool(app.data!), d.events, readiness(d.bank, d.events, t), left, app.rand)
    if (!questions.length) { setMsg('Nothing ready for that on this device right now.'); return }
    const cfg = { questions, mode: 'tutor' as const, fixed: false, secondsPerItem: d.settings.examSeconds, device: d.settings.device, dueIds: new Set(d.due), label: 'Today' }
    app.setSession({ cfg, state: startSession(cfg, app.rand, Date.now()), practice: false })
    app.go('quiz')
  }

  if (!stored) {
    return (
      <section class="today card" aria-label="Today's list">
        <h2>How much time do you have today?</h2>
        <div class="today-times">
          {TODAY_MINUTES.map((m) => <button key={m} class="btn ghost" onClick={() => choose(m)}>{m} min</button>)}
        </div>
      </section>
    )
  }
  const done = stored.lines.map((l) => lineDone(l, stored.base, counts))
  const all = done.every(Boolean)
  return (
    <section class="today card" aria-label="Today's list">
      <div class="today-head">
        <h2>Today · {stored.minutes} min</h2>
        <button class="btn ghost small" onClick={() => { save(null); setStored(null) }}>Change</button>
      </div>
      {!stored.lines.length ? <p class="muted">Nothing is due and nothing new is waiting. Take the day, or open the bank.</p> : (
        <ol class="today-lines">
          {stored.lines.map((l, i) => (
            <li key={i} class={done[i] ? 'done' : ''}>
              <button class="today-line" disabled={done[i]} onClick={() => open(l)}>
                <Icon name={done[i] ? 'check' : l.kind === 'lesson' || l.kind === 'recall' ? 'layers' : 'study'} size={20} />
                <span>{label(l)}</span>
                <small>{done[i] ? 'Done' : `about ${l.minutes} min`}</small>
              </button>
            </li>
          ))}
        </ol>
      )}
      {stored.lines.length > 0 && all && <p class="good">All done for today.</p>}
      {msg && <p class="muted">{msg}</p>}
    </section>
  )
}
