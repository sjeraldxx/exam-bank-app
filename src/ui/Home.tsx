import { useEffect, useState } from 'preact/hooks'
import { localDate } from '../domain/config'
import type { Goal } from '../domain/types'
import { newId } from '../events/log'
import { goalKept } from '../stats/summary'
import { redoList } from '../stats/osce'
import { useApp } from './state'
import { greeting } from '../personal/greeting'
import { pickQuote } from '../personal/quotes'
import { goalCheer, personalBest, startCheer, type Cheer } from '../personal/cheers'
import { lastActiveDay, streak } from '../personal/streak'
import { continueQuestions } from '../session/select'
import { startSession } from '../session/engine'
import { parseLocalDate } from '../domain/config'
import { Icon } from './Icon'
import { ProgressRing } from './ProgressRing'
import { Toast } from './Toast'
import { dayPlan } from '../stats/plan'
import { openMock } from '../stats/mock'
import { SUBJECT_CODES } from '../domain/config'
import { startPlanRound } from './planSession'
import { daysText } from './Plan'
import { useMedia } from './useMedia'
import { planned, TodayPlan } from './Calendar'
import { CourseCard } from './Course'
import { PrescribeCard } from './Prescribe'
import { TodayCard } from './Today'
import { plannerState } from '../planner/engine'

export function goalText(goal?: Goal): string {
  if (!goal) return 'No goal set'
  if (goal.kind === 'count') return `Goal: ${goal.n} questions`
  if (goal.kind === 'topics') return `Goal: cover ${goal.topics.join(', ')}`
  if (goal.kind === 'osce') return `Goal: ${goal.n} OSCE station${goal.n === 1 ? '' : 's'}`
  return 'Goal: clear every due review'
}

function CheckIn() {
  const { data, record, now } = useApp()
  const [step, setStep] = useState<'choose' | 'goal'>('choose')
  const [kind, setKind] = useState<Goal['kind']>('count')
  const [n, setN] = useState(40)
  const [topics, setTopics] = useState<string[]>([])
  const [stations, setStations] = useState(2)
  const allTopics = [...new Set(data!.bank.map((q) => q.topic))].sort()

  const save = (dayType: 'lockin' | 'light', goal?: Goal) =>
    record([{ kind: 'checkin', id: newId(), at: now().toISOString(), device: data!.settings.device, date: data!.today, dayType, ...(goal ? { goal } : {}) }])

  if (step === 'choose') {
    return (
      <section class="checkin" aria-labelledby="checkin-h">
        <h2 id="checkin-h">What kind of day is it?</h2>
        <div class="daychoice">
          <button class="day lockin" onClick={() => setStep('goal')}>
            <strong>Lock in</strong>
            <span>I have time. Hold me to a goal.</span>
          </button>
          <button class="day light" onClick={() => void save('light')}>
            <strong>Light day</strong>
            <span>No promises. Whatever I can manage counts.</span>
          </button>
        </div>
      </section>
    )
  }

  const goal: Goal = kind === 'count' ? { kind, n } : kind === 'topics' ? { kind, topics } : kind === 'osce' ? { kind, n: stations } : { kind: 'clearDue' }
  const valid = kind !== 'topics' || topics.length > 0
  return (
    <section class="checkin" aria-labelledby="goal-h">
      <h2 id="goal-h">Set today's goal</h2>
      <div class="seg" role="radiogroup" aria-label="Goal type">
        {([['count', 'Number of questions'], ['topics', 'Cover topics'], ['clearDue', 'Clear due reviews'], ['osce', 'OSCE stations']] as const).map(([k, label]) => (
          <label key={k} class={kind === k ? 'on' : ''}>
            <input type="radio" name="goalkind" checked={kind === k} onChange={() => setKind(k)} />
            {label}
          </label>
        ))}
      </div>
      {kind === 'count' && (
        <label class="field">
          How many questions?
          <input type="number" inputMode="numeric" min={1} max={500} value={n} onInput={(e) => setN(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
        </label>
      )}
      {kind === 'topics' && (
        <fieldset class="chips">
          <legend>Topics to cover today</legend>
          {allTopics.map((t) => (
            <label key={t} class={topics.includes(t) ? 'chip on' : 'chip'}>
              <input type="checkbox" checked={topics.includes(t)} onChange={() => setTopics(topics.includes(t) ? topics.filter((x) => x !== t) : [...topics, t])} />
              {t}
            </label>
          ))}
        </fieldset>
      )}
      {kind === 'clearDue' && <p class="muted">{data!.due.length} reviews are due right now.</p>}
      {kind === 'osce' && (
        <label class="field">
          How many OSCE stations?
          <input type="number" inputMode="numeric" min={1} max={20} value={stations} onInput={(e) => setStations(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
        </label>
      )}
      <div class="row">
        <button class="ghost" onClick={() => setStep('choose')}>Back</button>
        <button class="primary" disabled={!valid} onClick={() => void save('lockin', goal)}>Set today's goal</button>
      </div>
    </section>
  )
}

function once(key: string): boolean {
  try {
    if (localStorage.getItem(key)) return false
    localStorage.setItem(key, '1')
  } catch { /* storage unavailable: show anyway */ }
  return true
}

/** Must match the media query that puts .home-side beside .home-main in styles.css. */
const HOME_TWO_COLUMNS = '(min-width: 900px)'

function Countdown() {
  const app = useApp()
  const d = app.data!
  const [msg, setMsg] = useState<string | null>(null)
  const plan = dayPlan(d.bank, d.events, d.due, d.today)
  if (!plan) {
    return (
      <button class="countdown card empty-cd" onClick={() => app.go('plan')}>
        <Icon name="target" />
        <span><strong>Set your exam dates</strong><small>Get a countdown and a daily plan for your comprehensive exams and the PLE.</small></span>
      </button>
    )
  }
  const reviewsLeft = plan.due
  const newLeft = Math.max(0, plan.newTarget - plan.newDone)
  return (
    <section class="countdown card" aria-label="Exam countdown">
      <button class="cd-head" onClick={() => app.go('plan')} aria-label={`${plan.exam.label} ${daysText(plan.exam.daysLeft)}. Edit exam dates`}>
        <span class="cd-days"><b>{plan.exam.daysLeft}</b><small>{plan.exam.daysLeft === 1 ? 'day' : 'days'}</small></span>
        <span class="cd-label"><strong>{plan.exam.label}</strong><small>{new Date(plan.exam.date + 'T00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</small></span>
      </button>
      <p class="cd-today">
        {plan.phase === 'learn'
          ? <>Today: {reviewsLeft} review{reviewsLeft === 1 ? '' : 's'} due · {plan.newDone}/{plan.newTarget} new questions</>
          : plan.phase === 'review' ? <>Final {plan.exam.daysLeft} days: reviews, weak spots and mock blocks. {reviewsLeft} due.</> : <>Exam day. Good luck!</>}
      </p>
      {plan.phase !== 'exam_day' && (reviewsLeft > 0 || newLeft > 0)
        ? <button class="btn primary block" onClick={() => startPlanRound(app) || setMsg('Nothing ready on this device right now.')}>Start today's plan</button>
        : plan.phase === 'learn' && <p class="good">Today's plan is done.</p>}
      {msg && <p class="muted">{msg}</p>}
    </section>
  )
}

function WeekStrip({ onOpen }: { onOpen: () => void }) {
  const { data } = useApp()
  const d = data!
  const days: { date: string; n: number; label: string }[] = []
  const base = parseLocalDate(d.today)
  for (let i = 6; i >= 0; i--) {
    const x = new Date(base); x.setDate(x.getDate() - i)
    days.push({ date: localDate(x), n: 0, label: 'SMTWTFS'[x.getDay()] })
  }
  let right = 0, total = 0
  for (const e of d.events) if (e.kind === 'attempt') {
    const day = days.find((y) => y.date === localDate(new Date(e.at)))
    if (day) { day.n++; total++; if (e.correct) right++ }
  }
  const max = Math.max(1, ...days.map((y) => y.n))
  const st = streak(d.events, d.today)
  return (
    <button class="week card" onClick={onOpen} aria-label="This week, open Progress">
      <div class="week-bars" aria-hidden="true">
        {days.map((y) => (
          <span key={y.date} class={y.date === d.today ? 'wb is-today' : 'wb'}>
            <i style={{ height: `${Math.max(6, (y.n / max) * 100)}%` }} class={y.n ? '' : 'zero'} />
            <small>{y.label}</small>
          </span>
        ))}
      </div>
      <div class="week-stats">
        <span><b>{total}</b> this week</span>
        <span><b>{total ? Math.round((right / total) * 100) : 0}%</b> accuracy</span>
        <span class="streak"><Icon name="flame" size={18} /><b>{st}-day streak</b></span>
      </div>
    </button>
  )
}

export function Home() {
  const app = useApp()
  const { data, go, setSetupPreset, session, activeStation, setOpenStation, now, setSession, rand } = app
  const d = data!
  const sideBySide = useMedia(HOME_TWO_COLUMNS)
  const [quoteOffset, setQuoteOffset] = useState(0)
  const [hint, setHint] = useState<string | null>(null)
  const [toast, setToast] = useState<Cheer | null>(null)
  const done = d.events.filter((e) => e.kind === 'attempt' && localDate(new Date(e.at)) === d.today).length
  const c = d.todayCheckin
  const kept = c?.goal ? goalKept(c.goal, d.today, d.events, d.bank) : false

  useEffect(() => {
    if (!d.bank.length) return
    if (kept && once(`cheer-goal-${d.today}`)) { setToast(goalCheer(d.name)); return }
    const best = personalBest(d.events, d.today, d.name)
    if (best && once(`cheer-best-${d.today}`)) { setToast(best); return }
    if (once(`cheer-start-${d.today}`)) {
      setToast(startCheer({ name: d.name, today: d.today, lastActiveDay: lastActiveDay(d.events, d.today), streak: streak(d.events, d.today), firstToday: done === 0 }))
    }
  }, [kept])

  if (!d.bank.length) {
    return (
      <section class="empty">
        <h2>Your bank is empty</h2>
        <p>Add a CSV of questions, or connect GitHub so your questions come in on their own.</p>
        <div class="row">
          <button class="btn primary" onClick={() => go('import')}>Add questions</button>
          <button class="btn ghost" onClick={() => go('settings')}>Connect GitHub</button>
        </div>
      </section>
    )
  }

  const t = now()
  const quote = pickQuote(t, quoteOffset)
  const size = d.settings.defaultSessionSize ?? 20
  const redo = redoList(d.stations, d.events, t).length
  const goalN = c?.goal?.kind === 'count' ? c.goal.n : c?.goal?.kind === 'osce' ? c.goal.n : undefined
  const goalDone = c?.goal?.kind === 'osce' ? d.events.filter((e) => e.kind === 'osce' && localDate(new Date(e.at)) === d.today).length : done

  const preset = (p: Parameters<typeof setSetupPreset>[0]) => { setSetupPreset(p); go('setup') }
  const continueNow = () => {
    const ctx = { schedule: d.schedule, weakTopics: d.weakTopics, now: t, rand, hasMedia: (p: string) => d.media.has(p), caseMedia: (id: string) => d.cases.get(id)?.media ?? [] }
    const questions = continueQuestions(d.bank, size, ctx)
    if (!questions.length) { setHint('Nothing ready to study on this device yet. Some images haven\'t downloaded — open the app online to sync them.'); return }
    const cfg = { questions, mode: 'tutor' as const, fixed: false, secondsPerItem: d.settings.examSeconds, device: d.settings.device, dueIds: new Set(d.due) }
    setSession({ cfg, state: startSession(cfg, rand, Date.now()), practice: false })
    go('quiz')
  }

  const planDone = planned(plannerState(d.events), d.today)
  const subjectsInBank = SUBJECT_CODES.filter((x) => d.bank.some((q) => q.subject === x))
  const om = openMock(d.events, subjectsInBank)
  const mockText = om ? `${om.blocks.size} of ${subjectsInBank.length} subjects done` : 'Timed, scored like the PLE'
  const status = [d.due.length ? `${d.due.length} due` : 'Nothing due', d.weakTopics.size ? `${d.weakTopics.size} weak topic${d.weakTopics.size === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ')

  return (
    <>
      <div class="home-grid">
      <div class="home-main">
      <header class="hello">
        <h2>{greeting(d.name, t)}</h2>
        <button class="quote" aria-label={`${quote.text}${quote.author ? ` — ${quote.author}` : ''}. Tap for another quote`} onClick={() => setQuoteOffset(quoteOffset + 1)}>
          <span>“{quote.text}”</span>{quote.author && <small>— {quote.author}</small>}
        </button>
      </header>

      {!planDone && <TodayPlan />}
      <TodayCard />
      {!planDone ? null : !c ? <div class="hero card"><CheckIn /></div> : (
        <section class={`hero card ${c.dayType}`} aria-label="Today">
          <div class="hero-top">
            {c.dayType === 'lockin' && goalN !== undefined
              ? <ProgressRing value={goalDone} max={goalN} label="Today's goal" />
              : <div class={kept ? 'hero-badge kept' : 'hero-badge'}><Icon name={kept ? 'check' : c.dayType === 'lockin' ? 'target' : 'moon'} size={30} /></div>}
            <div class="hero-text">
              <p class="daytype">{c.dayType === 'lockin' ? 'Lock-in day' : 'Light day'}</p>
              <p class="goal">{c.dayType === 'lockin' ? goalText(c.goal) : 'No goal today'}</p>
              <p class="done">{done} answered today{kept ? ', goal met' : ''}</p>
            </div>
          </div>
          <p class="hero-status">{status}</p>
          {session
            ? <button class="btn primary block" onClick={() => go('quiz')}>Resume session ({session.state.answers.filter(Boolean).length}/{session.cfg.questions.length})</button>
            : <button class="btn primary block" onClick={continueNow}>Continue studying<Icon name="chevron" size={20} /></button>}
          {session && <p class="muted small-note">You have a paused session.</p>}
        </section>
      )}
      {planDone && <TodayPlan />}
      {!sideBySide && <Countdown />}
      {!c && session && (
        <section class="resume">
          <p>You have a paused session ({session.state.answers.filter(Boolean).length} of {session.cfg.questions.length} answered).</p>
          <button class="btn primary" onClick={() => go('quiz')}>Resume session</button>
        </section>
      )}

      {activeStation && (
        <section class="resume">
          <p>You have an OSCE station in progress: {d.stations.find((s) => s.id === activeStation.stationId)?.title ?? 'station'}.</p>
          <button class="btn primary" onClick={() => { setOpenStation(activeStation.stationId); go('osce-station') }}>Resume station</button>
        </section>
      )}

      <section class="shortcuts" aria-label="Shortcuts">
        <button class="shortcut" onClick={() => d.weakTopics.size ? preset({ kind: 'weak' }) : setHint('Nothing to fix yet. Keep answering and the topics you miss most will show up here.')}>
          <Icon name="target" /><strong>Weak spots</strong><span>{d.weakTopics.size ? [...d.weakTopics].slice(0, 2).join(', ') : 'No weak topics yet'}</span>
        </button>
        <button class="shortcut" onClick={() => go('osce')}>
          <Icon name="osce" /><strong>OSCE</strong><span>{redo ? `${redo} OSCE station${redo === 1 ? '' : 's'} due for a redo` : d.stations.length ? `${d.stations.length} stations` : 'Arrive on sync'}</span>
        </button>
        <CourseCard />
        <PrescribeCard />
        <button class="shortcut" onClick={() => go('mock')}>
          <Icon name="clock" /><strong>Mock board</strong><span>{mockText}</span>
        </button>
        <button class="shortcut" onClick={() => { app.setRecallSet(null); go('recall') }}>
          <Icon name="sheet" /><strong>Recall sheet</strong><span>Your misses, on one page</span>
        </button>
        <button class="shortcut" onClick={() => { app.setRecallSet(null); go('listen') }}>
          <Icon name="headphones" /><strong>Listen</strong><span>Hands-free review</span>
        </button>
        <button class="shortcut" onClick={() => preset(null)}>
          <Icon name="sliders" /><strong>Custom session</strong><span>{d.bank.length} questions</span>
        </button>
      </section>
      {hint && <p class="hint" role="status">{hint}</p>}
      </div>
      <div class="home-side">
      {sideBySide && <Countdown />}
      <WeekStrip onOpen={() => go('progress')} />
      </div>
      </div>
      {toast && <Toast cheer={toast} onClose={() => setToast(null)} />}
    </>
  )
}
