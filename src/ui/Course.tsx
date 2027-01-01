import { courseInfo, coursesWithLessons, pickCourse } from '../course/courses'
import { nextCoverage } from '../stats/examCoverage'
import { useMemo, useState } from 'preact/hooks'
import { matches } from '../course/answer'
import { courseOrder, lessonProgress, nextLesson } from '../course/progress'
import { itemKey, type Lesson, type RecallItem, type Step } from '../course/types'
import type { Event } from '../domain/types'
import { newId } from '../events/log'
import { Diagram } from './Diagram'
import { Icon } from './Icon'
import { useApp } from './state'

let lastStamp = 0

function useCourse() {
  const app = useApp()
  const d = app.data!
  const progress = useMemo(() => lessonProgress(d.events), [d.events])
  const lessons = useMemo(() => [...d.lessons].sort(courseOrder), [d.lessons])
  // Each course event is stamped after the last one, so the latest step wins even within one millisecond.
  const put = (e: Record<string, unknown>) => {
    let max = 0
    for (const x of d.events) if (x.kind === 'lessonstep' || x.kind === 'lessondone' || x.kind === 'recall') max = Math.max(max, Date.parse(x.at))
    const t = Math.max(app.now().getTime(), max + 1, lastStamp + 1)
    lastStamp = t
    const at = new Date(t).toISOString()
    return app.record([{ id: newId(), at, device: d.settings.device, ...e } as Event])
  }
  return { app, d, progress, lessons, put }
}

/** The Study page card: reviews due, the next lesson, or a note that lessons come with sync. */
export function CourseCard() {
  const { app, d, progress, lessons } = useCourse()
  const course = pickCourse(lessons, d.events, nextCoverage(d.events, d.today)?.coverage)
  const next = nextLesson(lessons.filter((l) => l.course === course), progress.done) ?? nextLesson(lessons, progress.done)
  const text = !lessons.length ? 'Lessons arrive when you sync' : d.recallDue.length ? `${d.recallDue.length} recall review${d.recallDue.length === 1 ? '' : 's'} due` : next ? `Next: ${next.title}` : 'All lessons done'
  return (
    <button class="shortcut course-card" onClick={() => { app.setCourseNav({ course: next?.course }); app.go('course') }}>
      <Icon name="layers" /><strong>Courses</strong><span>{text}</span>
    </button>
  )
}

export function Course() {
  const { app, d, progress, lessons: all } = useCourse()
  const present = coursesWithLessons(all)
  const cur = app.courseNav.course && present.some((c) => c.id === app.courseNav.course) ? app.courseNav.course : pickCourse(all, d.events, nextCoverage(d.events, d.today)?.coverage)
  const lessons = all.filter((l) => l.course === cur)
  const next = nextLesson(lessons, progress.done)
  const open = (id: string) => { app.setCourseNav({ lessonId: id, course: cur }); app.go('lesson') }
  const units = [...new Map(lessons.map((l) => [l.unit, lessons.filter((x) => x.unit === l.unit)])).entries()]
  return (
    <section class="course">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => app.go('home')}><Icon name="back" /></button>
        <h2>Courses</h2>
      </div>
      {present.length > 1 && (
        <div class="seg course-tabs" role="tablist" aria-label="Courses">
          {present.map((c) => <button key={c.id} role="tab" aria-selected={c.id === cur} class={c.id === cur ? 'on' : ''} onClick={() => app.setCourseNav({ course: c.id })}>{c.short}</button>)}
        </div>
      )}
      {!all.length ? (
        <div class="empty">
          <p><strong>Lessons arrive when you sync.</strong> They come from your data repo, the same way new questions do.</p>
          <button class="btn primary" onClick={() => app.go('settings')}>Go to sync settings</button>
        </div>
      ) : (
        <>
          <p class="muted">{courseInfo(cur).blurb} {lessons.filter((l) => progress.done.has(l.id)).length} of {lessons.length} done.</p>
          <div class="course-next">
            {d.recallDue.length > 0 && (
              <button class="btn primary block" onClick={() => { app.setCourseNav({ recall: d.recallDue.slice(0, 30), course: cur }); app.go('courserecall') }}>
                <Icon name="sync" size={18} />Review {Math.min(30, d.recallDue.length)} recall item{d.recallDue.length === 1 ? '' : 's'}
              </button>
            )}
            {next && (
              <button class={d.recallDue.length ? 'btn ghost block' : 'btn primary block'} onClick={() => open(next.id)}>
                {progress.step.has(next.id) ? 'Continue' : 'Start'}: {next.title}<Icon name="chevron" size={18} />
              </button>
            )}
          </div>
          {units.map(([unit, ls]) => (
            <div key={unit} class="card course-unit">
              <h3>{unit}</h3>
              <ol class="lesson-list">
                {ls.map((l) => {
                  const done = progress.done.has(l.id)
                  const started = progress.step.has(l.id)
                  return (
                    <li key={l.id}>
                      <button aria-label={`Open ${l.title}`} onClick={() => open(l.id)}>
                        <span class={done ? 'lstate done' : started ? 'lstate started' : 'lstate'}>{done ? <Icon name="check" size={16} /> : null}</span>
                        <span class="ltext"><strong>{l.title}</strong><small>{l.kind === 'surgery' ? 'Surgery memory · ' : l.kind === 'clinical' ? 'Clinical memory · ' : ''}{l.minutes} min · {done ? 'Done' : started ? 'In progress' : 'Not started'}</small></span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </div>
          ))}
        </>
      )}
    </section>
  )
}

export function LessonPlayer() {
  const { app, d, progress, put } = useCourse()
  const lesson = d.lessons.find((l) => l.id === app.courseNav.lessonId)
  const [step, setStep] = useState(() => Math.min(progress.step.get(app.courseNav.lessonId ?? '') ?? 0, (lesson?.steps.length ?? 1) - 1))
  if (!lesson) return <section><p class="notice">That lesson isn't on this device anymore.</p><button class="btn ghost" onClick={() => app.go('course')}>Back to the course</button></section>
  const go = (n: number) => { setStep(n); void put({ kind: 'lessonstep', lessonId: lesson.id, step: n }) }
  const last = step === lesson.steps.length - 1
  const finish = async () => {
    await put({ kind: 'lessondone', lessonId: lesson.id })
    app.setCourseNav({ recall: lesson.items.map((i) => itemKey(lesson.id, i.id)), lessonId: lesson.id, course: lesson.course })
    app.go('courserecall')
  }
  return (
    <section class="lesson">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Leave lesson" onClick={() => app.go('course')}><Icon name="close" /></button>
        <h2>{lesson.title}</h2>
      </div>
      <div class="lesson-dots" aria-label={`Step ${step + 1} of ${lesson.steps.length}`}>
        {lesson.steps.map((_, i) => <span key={i} class={i === step ? 'on' : i < step ? 'past' : ''} />)}
      </div>
      {step === 0 && (
        <div class="lesson-intro">
          <p><strong>Goal:</strong> {lesson.goal}</p>
          <p class="muted"><strong>Left out on purpose:</strong> {lesson.leaveOut}</p>
        </div>
      )}
      <StepView key={`${lesson.id}-${step}`} lesson={lesson} step={lesson.steps[step]} />
      <div class="lesson-nav">
        <button class="btn ghost" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
        {last ? <button class="btn primary" onClick={() => void finish()}>Finish lesson</button> : <button class="btn primary" onClick={() => go(step + 1)}>Next</button>}
      </div>
      {lesson.sources.length > 0 && step === lesson.steps.length - 1 && <p class="muted small-note sources">Checked against: {lesson.sources.join('; ')}</p>}
    </section>
  )
}

function StepView({ lesson, step }: { lesson: Lesson; step: Step }) {
  const { d } = useCourse()
  const spec = (id: string) => lesson.diagrams.find((x) => x.id === id)!
  const [hidden, setHidden] = useState(false)
  const [revealed, setRevealed] = useState<string[]>([])
  const [shown, setShown] = useState(1)
  const [cells, setCells] = useState<string[]>([])
  const reveal = (id: string) => setRevealed((r) => (r.includes(id) ? r : [...r, id]))
  switch (step.type) {
    case 'diagram': {
      const sp = spec(step.diagram)
      return (
        <div class="step">
          <div class="seg" role="group" aria-label="Labels">
            <button class={!hidden ? 'seg-btn on' : 'seg-btn'} aria-pressed={!hidden} onClick={() => setHidden(false)}>Study</button>
            <button class={hidden ? 'seg-btn on' : 'seg-btn'} aria-pressed={hidden} onClick={() => { setHidden(true); setRevealed([]) }}>Hide labels</button>
          </div>
          <Diagram spec={sp} svg={d.svgs.get(sp.id) ?? ''} mode={hidden ? 'hide' : 'study'} revealed={revealed} onPart={hidden ? reveal : undefined} />
          {step.caption && <p class="caption">{step.caption}</p>}
          {hidden && (
            <>
              <p class="small-note">Name each part in your head, then tap it (or its number) to check.</p>
              <div class="part-buttons">
                {sp.parts.map((p, i) => (
                  <button key={p.id} class={revealed.includes(p.id) ? 'chip on' : 'chip'} aria-label={`Show ${p.name}`} onClick={() => reveal(p.id)}>
                    {revealed.includes(p.id) ? p.name : `Part ${i + 1}`}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )
    }
    case 'build': {
      const sp = spec(step.diagram)
      return (
        <div class="step">
          <Diagram spec={sp} svg={d.svgs.get(sp.id) ?? ''} mode="build" shown={shown} />
          <ol class="build-notes">
            {step.groups.slice(0, shown).map((g, i) => <li key={i} class={i === shown - 1 ? 'on' : ''}>{g.note}</li>)}
          </ol>
          <div class="row tight">
            {shown < step.groups.length
              ? <button class="btn primary small" onClick={() => setShown(shown + 1)}>Next part</button>
              : <button class="btn ghost small" onClick={() => setShown(1)}>Build it again</button>}
            <span class="muted small-note">{shown} of {step.groups.length}</span>
          </div>
        </div>
      )
    }
    case 'table':
      return (
        <div class="step table-wrap">
          <table class="course-table">
            <thead><tr>{step.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {step.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.cells.map((c, ci) => {
                    const k = `${ri}-${ci}`
                    return <td key={ci}>{r.test?.includes(ci) && !cells.includes(k) ? <button class="reveal-cell" onClick={() => setCells([...cells, k])}>Tap to reveal</button> : c}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {step.rows.some((r) => r.test?.length) && <p class="small-note">Say each blank out loud before you tap it.</p>}
        </div>
      )
    case 'mnemonic':
      return (
        <div class="step mnemonic">
          <p class="mnemonic-main">{step.mnemonic}</p>
          <ul>{step.expansion.map((x) => <li key={x}>{x}</li>)}</ul>
          {step.tip && <p class="muted">{step.tip}</p>}
        </div>
      )
    case 'surgeon':
      return <div class="step surgeon"><p class="surgeon-h"><Icon name="osce" size={18} />Why a surgeon cares</p><p>{step.text}</p></div>
    case 'clinical':
      return <div class="step surgeon"><p class="surgeon-h"><Icon name="osce" size={18} />In the clinic</p><p>{step.text}</p></div>
    case 'note':
      return <div class="step"><p>{step.text}</p></div>
  }
}

type Grade = 'again' | 'hard' | 'good'
const GRADES: [Grade, string][] = [['again', 'Forgot'], ['hard', 'Hard'], ['good', 'Got it']]

export function CourseRecall() {
  const { app, d, put } = useCourse()
  const keys = app.courseNav.recall ?? []
  const [i, setI] = useState(0)
  const [tally, setTally] = useState<Record<Grade, number>>({ again: 0, hard: 0, good: 0 })
  const find = (key: string) => {
    const [lid, iid] = key.split('/')
    const lesson = d.lessons.find((l) => l.id === lid)
    const item = lesson?.items.find((x) => x.id === iid)
    return lesson && item ? { lesson, item } : null
  }
  const live = keys.filter((k) => find(k))
  const backTo = () => app.go(app.courseNav.lessonId && !app.courseNav.recall ? 'lesson' : 'course')
  if (i >= live.length) {
    return (
      <section class="course">
        <div class="pagehead"><h2>Recall done</h2></div>
        <div class="card">
          <p><strong>{tally.good}</strong> got it · <strong>{tally.hard}</strong> hard · <strong>{tally.again}</strong> forgot</p>
          <p class="muted">The ones you forgot come back tomorrow. The rest come back later, spaced further apart each time you get them.</p>
          <button class="btn primary" onClick={backTo}>Back to the course</button>
        </div>
      </section>
    )
  }
  const { lesson, item } = find(live[i])!
  const grade = async (g: Grade) => {
    await put({ kind: 'recall', itemId: live[i], rating: g })
    setTally({ ...tally, [g]: tally[g] + 1 })
    setI(i + 1)
  }
  return (
    <section class="course">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Stop reviewing" onClick={() => app.go('course')}><Icon name="close" /></button>
        <h2>Recall</h2>
      </div>
      <RecallCard key={live[i]} lesson={lesson} item={item} n={i + 1} total={live.length} onGrade={(g) => void grade(g)} />
    </section>
  )
}

function shuffle<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs]
  for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [a[k], a[j]] = [a[j], a[k]] }
  // Never start in the right order.
  if (a.length > 1 && a.every((x, idx) => x === xs[idx])) a.push(a.shift()!)
  return a
}

function RecallCard({ lesson, item, n, total, onGrade }: { lesson: Lesson; item: RecallItem; n: number; total: number; onGrade: (g: Grade) => void }) {
  const { app, d } = useCourse()
  const [typed, setTyped] = useState('')
  const [checked, setChecked] = useState<boolean | null>(null)
  const [shown, setShown] = useState(false)
  const chips = useMemo(() => (item.type === 'order' ? shuffle(item.sequence, app.rand) : []), [item])
  const [picked, setPicked] = useState<string[]>([])
  const [slips, setSlips] = useState(0)
  const [slip, setSlip] = useState<string | null>(null)

  let prompt = ''
  let answer = ''
  let aliases: string[] = []
  let others: string[] = []
  let body = null
  if (item.type === 'label') {
    const sp = lesson.diagrams.find((x) => x.id === item.diagram)!
    const p = sp.parts.find((x) => x.id === item.part)!
    prompt = 'What is the highlighted structure?'
    answer = p.name; aliases = p.aliases; others = sp.parts.filter((x) => x.id !== p.id).flatMap((x) => [x.name, ...x.aliases])
    body = <Diagram spec={sp} svg={d.svgs.get(sp.id) ?? ''} mode="highlight" part={p.id} />
  } else if (item.type === 'blank') {
    prompt = 'Fill the blank.'
    answer = item.answer; aliases = item.aliases; others = item.wrong ?? []
    body = <p class="blank-text">{item.text.replace('___', shown ? `[${item.answer}]` : '_____')}</p>
  } else if (item.type === 'cell') {
    const st = lesson.steps[item.step] as Extract<Step, { type: 'table' }>
    prompt = 'Fill the missing cell.'
    answer = st.rows[item.row].cells[item.col]; aliases = item.aliases ?? []
    others = st.rows.filter((_, ri) => ri !== item.row).map((row) => row.cells[item.col]).filter(Boolean)
    body = (
      <div class="table-wrap">
        <table class="course-table">
          <thead><tr>{st.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody><tr>{st.rows[item.row].cells.map((c, ci) => <td key={ci} class={ci === item.col ? 'blank-cell' : ''}>{ci === item.col ? (shown ? c : '?') : c}</td>)}</tr></tbody>
        </table>
      </div>
    )
  } else {
    prompt = item.prompt || 'Tap them in order.'
    const done = picked.length === item.sequence.length
    const tap = (x: string) => {
      if (done || picked.includes(x)) return
      if (x === item.sequence[picked.length]) { setPicked([...picked, x]); setSlip(null) } else { setSlips(slips + 1); setSlip(x) }
    }
    body = (
      <>
        <ol class="order-picked">{picked.map((x) => <li key={x}>{x}</li>)}</ol>
        <div class="part-buttons">
          {chips.filter((x) => !picked.includes(x)).map((x) => <button key={x} class={slip === x ? 'chip slip' : 'chip'} onClick={() => tap(x)}>{x}</button>)}
        </div>
        {slip && !done && <p class="miss-text small-note" role="status">Not that one yet.</p>}
        {done && <p class="good" role="status">Right order{slips ? `, with ${slips} slip${slips === 1 ? '' : 's'}` : ''}.</p>}
      </>
    )
  }
  const orderDone = item.type === 'order' && picked.length === item.sequence.length
  const canGrade = shown || checked !== null || orderDone
  return (
    <div class="card recall-card" role="region" aria-label={`Recall ${n} of ${total}`}>
      <p class="muted small-note">{lesson.title} · {n} of {total}</p>
      <h3>{prompt}</h3>
      {body}
      {item.type !== 'order' && (
        <form class="recall-type" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) setChecked(matches(typed, answer, aliases, others)) }}>
          <label class="field">Your answer (optional)<input type="text" value={typed} autocomplete="off" onInput={(e) => { setTyped((e.target as HTMLInputElement).value); setChecked(null) }} /></label>
          <button type="submit" class="btn ghost small" disabled={!typed.trim()}>Check</button>
        </form>
      )}
      {checked !== null && <p class={checked ? 'good' : 'miss-text'} role="status">{checked ? 'Matches' : "Doesn't match"}</p>}
      {(shown || checked !== null) && item.type !== 'order' && <p class="recall-answer">Answer: <strong>{answer}</strong></p>}
      {item.type === 'order' && shown && <ol class="order-picked answer">{item.sequence.map((x) => <li key={x}>{x}</li>)}</ol>}
      {!canGrade && <button class="btn primary" onClick={() => setShown(true)}>Show answer</button>}
      {canGrade && (
        <div class="grades" role="group" aria-label="How well did you remember?">
          {GRADES.map(([g, label]) => <button key={g} class={`btn grade-${g}`} onClick={() => onGrade(g)}>{label}</button>)}
        </div>
      )}
    </div>
  )
}
