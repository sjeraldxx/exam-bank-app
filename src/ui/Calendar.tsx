import { plannerIcs } from '../planner/ics'
import { useMemo, useState } from 'preact/hooks'
import { addDays, parseLocalDate, SUBJECTS } from '../domain/config'
import type { CalItemEvent, Event, SubjectCode } from '../domain/types'
import { newId } from '../events/log'
import {
  dayPlan, dayProgress, examPeriodStart, nowAndNext, planStreak, plannerState, statusOf, termWeek, trackable, weekDates, weekStart,
  dayTypeOf, shiftEdits, type Day, type PlannerState, type Status,
} from '../planner/engine'
import { type Category, CATEGORY_LABEL, clock, DAY_TYPE_HELP, DAY_TYPE_LABEL, fromMin, STUDY, toMin, type DayBlock, type DayType } from '../planner/types'
import { Icon } from './Icon'
import { useApp } from './state'
import { AddActivity } from './AddActivity'
import { routineReminders, setRoutineReminders } from './Reminders'

export interface NewItem { date: string; title: string; start: string; end: string; category: Category; subject?: SubjectCode }

export type CalView = 'day' | 'week' | 'month'
/** A date and view to open the calendar on next, set by links from other screens; otherwise it opens on today. */
let pending: { date: string; view: CalView; add?: boolean } | null = null
export function openCalendarOn(date: string, view: CalView = 'day', add = false) { pending = { date, view, add } }

const DAY_TYPES: DayType[] = ['regular', 'normal', 'exam', 'rest']
const SKIP_REASONS = ['Too tired', 'Ran out of time', 'Class ran late', 'Something came up', 'Not needed']
const STATUS_LABEL: Record<Status, string> = { done: 'Done', partial: 'Partly', skipped: 'Skipped' }

const dateLong = (date: string) => parseLocalDate(date).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' })
const dateShort = (date: string) => parseLocalDate(date).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' })
const monthTitle = (date: string) => parseLocalDate(date).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })
export const hours = (mins: number) => {
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`
}
export const range = (b: DayBlock) => `${clock(b.start)} – ${clock(b.end)}`
const subjectName = (s?: SubjectCode) => (s ? SUBJECTS[s]?.name ?? s : undefined)

export function termLine(s: PlannerState, date: string): string {
  const t = s.template
  const wk = termWeek(t, date)
  if (wk === 0) return `${t.termName} starts ${dateShort(t.termStart)}`
  if (wk <= t.termWeeks) return `${t.termName} · week ${wk} of ${t.termWeeks}`
  if (date < addDays(examPeriodStart(t), 14)) return `${t.termName} · exam period`
  return `${t.termName} finished`
}

/** A timestamp no earlier than now and strictly after every planner event already recorded. */
export function laterThan(events: Event[], now: Date): string {
  let max = ''
  for (const e of events) if ((e.kind === 'daytype' || e.kind === 'blockedit' || e.kind === 'blockstatus' || e.kind === 'calitem' || e.kind === 'template') && e.at > max) max = e.at
  const t = max ? Math.max(now.getTime(), new Date(max).getTime() + 1) : now.getTime()
  return new Date(t).toISOString()
}

/** Shared writes for the calendar. */
export function usePlanner() {
  const { data, record, now } = useApp()
  const d = data!
  const s = useMemo(() => plannerState(d.events), [d.events])
  // Later changes must win even when two land in the same millisecond, so each one is stamped after the last.
  const stamp = (i: number) => new Date(new Date(laterThan(d.events, now())).getTime() + i).toISOString()
  const base = (i = 0) => ({ id: newId(), at: stamp(i), device: d.settings.device })
  const put = (e: Record<string, unknown>) => record([{ ...base(), ...e } as Event])
  const putAll = (es: Record<string, unknown>[]) => record(es.map((e, i) => ({ ...base(i), ...e }) as Event))
  return {
    s,
    today: d.today,
    nowMin: () => { const t = now(); return t.getHours() * 60 + t.getMinutes() },
    setDayType: (date: string, dayType: DayType) => put({ kind: 'daytype', date, dayType }),
    setStatus: (date: string, ref: string, status: Status | null, reason?: string) => put({ kind: 'blockstatus', date, ref, status, ...(reason ? { reason } : {}) }),
    edit: (date: string, ref: string, action: 'skip' | 'time' | 'restore', start?: string, end?: string) =>
      put({ kind: 'blockedit', date, ref, action, ...(start ? { start, end } : {}) }),
    /** Adds an activity, plus any one-day moves that make room for it, in one write. */
    addItem: (item: NewItem, moves: ReturnType<typeof shiftEdits> = []) =>
      putAll([{ kind: 'calitem', itemId: newId(), itemKind: 'event', ...item }, ...moves.map((m) => ({ kind: 'blockedit', ...m }))]),
    updateItem: (it: CalItemEvent, patch: Partial<CalItemEvent>) => {
      const { id: _i, at: _a, device: _d, ...rest } = it
      return put({ ...rest, ...patch })
    },
    /** Sets the kind of day and, with it, marks the day as planned. */
    planDay: (date: string, dayType: DayType) => put({ kind: 'daytype', date, dayType }),
  }
}

export function Calendar() {
  const p = usePlanner()
  const [start] = useState(() => { const x = pending; pending = null; return x })
  const [date, setDate] = useState(start?.date ?? p.today)
  const [view, setView] = useState<CalView>(start?.view ?? 'day')
  const step = view === 'day' ? 1 : view === 'week' ? 7 : 0
  const move = (dir: 1 | -1) => {
    if (step) { setDate(addDays(date, dir * step)); return }
    const x = parseLocalDate(date)
    const m = new Date(x.getFullYear(), x.getMonth() + dir, 1)
    setDate(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`)
  }
  const title = view === 'day' ? dateLong(date) : view === 'week' ? `Week of ${dateShort(weekStart(date))}` : monthTitle(date)
  const open = (d: string) => { setDate(d); setView('day') }
  return (
    <section class="calendar">
      <div class="cal-head">
        <div>
          <h2>Calendar</h2>
          <p class="muted cal-term">{termLine(p.s, date)}</p>
        </div>
        <div class="seg cal-views" role="radiogroup" aria-label="View">
          {(['day', 'week', 'month'] as CalView[]).map((v) => (
            <label key={v} class={view === v ? 'on' : ''}>
              <input type="radio" name="calview" checked={view === v} onChange={() => setView(v)} />
              {v[0].toUpperCase() + v.slice(1)}
            </label>
          ))}
        </div>
      </div>
      <div class="cal-nav">
        <button class="iconbtn" aria-label={`Previous ${view}`} onClick={() => move(-1)}><Icon name="back" /></button>
        <h3 aria-live="polite">{title}</h3>
        <button class="iconbtn" aria-label={`Next ${view}`} onClick={() => move(1)}><Icon name="chevron" /></button>
        {date !== p.today && <button class="btn ghost small" onClick={() => setDate(p.today)}>Today</button>}
      </div>
      {view === 'day' && <DayView p={p} date={date} startAdding={!!start?.add && date === start.date} />}
      {view === 'week' && <WeekView s={p.s} date={date} today={p.today} onOpen={open} />}
      {view === 'month' && <MonthView s={p.s} date={date} today={p.today} onOpen={open} />}
      <ReminderSettings />
      <PhoneExport p={p} />
    </section>
  )
}

type P = ReturnType<typeof usePlanner>

function PhoneExport({ p }: { p: P }) {
  const { now } = useApp()
  const [done, setDone] = useState(false)
  const exportIcs = () => {
    const t = now().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([plannerIcs(p.s, p.today, 28, t)], { type: 'text/calendar' }))
    a.download = `exam-bank-plan-${p.today}.ics`
    a.click()
    setTimeout(() => URL.revokeObjectURL?.(a.href), 1000)
    setDone(true)
  }
  return (
    <div class="card">
      <h3>Phone calendar</h3>
      <p class="muted">Download the next 4 weeks of your plan (not sleep or free time) and open the file to add it to your phone's calendar. Blocks with a reminder get an alert. If you export again later, delete the old events first (or import into a separate calendar) so blocks don't appear twice.</p>
      <button class="btn ghost" onClick={exportIcs}>Add to phone calendar</button>
      {done && <p class="muted small" role="status">Downloaded. On iPhone, open it from Files or Downloads and tap Add All.</p>}
    </div>
  )
}

function ReminderSettings() {
  const [routine, setRoutine] = useState(routineReminders())
  const canAsk = typeof Notification !== 'undefined'
  const [perm, setPerm] = useState(canAsk ? Notification.permission : 'denied')
  return (
    <details class="card reminder-settings">
      <summary>Reminders</summary>
      <p class="small-note">While the app is open, you get a banner and a short chime before activities you added. Routine reminders add wake-up, leaving for school, pickleball and lights out.</p>
      <label class={routine ? 'switch on' : 'switch'}>
        <input type="checkbox" checked={routine} onChange={() => { setRoutineReminders(!routine); setRoutine(!routine) }} />
        <strong>Remind me of my routine too</strong>
      </label>
      {canAsk && perm === 'default' && <button class="btn ghost small" onClick={() => void Notification.requestPermission().then(setPerm)}>Allow notifications</button>}
      <p class="muted small-note">The app can't ring while it's closed. For alarms that always go off, the next update adds your schedule to your iPhone or iPad Calendar.</p>
    </details>
  )
}

function DayView({ p, date, startAdding = false }: { p: P; date: string; startAdding?: boolean }) {
  const day = dayPlan(p.s, date)
  const prog = dayProgress(p.s, day)
  const [openRef, setOpenRef] = useState<string | null>(null)
  const [adding, setAdding] = useState(startAdding)
  const [added, setAdded] = useState<string | null>(null)
  const isToday = date === p.today
  const nowMin = isToday ? p.nowMin() : -1
  const { now } = isToday ? nowAndNext(day, nowMin) : { now: null }
  return (
    <>
      <div class="card cal-daytype">
        <div class="seg" role="radiogroup" aria-label="Kind of day">
          {DAY_TYPES.map((t) => (
            <label key={t} class={day.dayType === t ? 'on' : ''}>
              <input type="radio" name={`daytype-${date}`} checked={day.dayType === t} onChange={() => void p.setDayType(date, t)} />
              {DAY_TYPE_LABEL[t]}
            </label>
          ))}
        </div>
        <p class="muted small-note">{DAY_TYPE_HELP[day.dayType]}</p>
      </div>

      {prog.tracked > 0 && (
        <div class="cal-summary" aria-label="Progress for this day">
          <div class="bar"><span style={{ width: `${Math.round(prog.percent * 100)}%` }} /></div>
          <p>
            <strong>{prog.done} of {prog.tracked} done</strong>
            {prog.partial ? ` · ${prog.partial} partly` : ''}{prog.skipped ? ` · ${prog.skipped} skipped` : ''}
            {prog.studyPlanned ? ` · ${hours(prog.studyDone)} of ${hours(prog.studyPlanned)} study` : ''}
          </p>
        </div>
      )}

      {adding
        ? <AddActivity key={date} p={p} date={date} onDone={(msg) => { setAdding(false); setAdded(msg ?? null) }} />
        : <button class="btn primary small add-btn" onClick={() => { setAdded(null); setAdding(true) }}><Icon name="plus" size={18} />Add an activity</button>}
      {added && <p class="notice" role="status">{added}</p>}

      <ol class="timeline" aria-label={`Schedule for ${dateLong(date)}`}>
        {day.blocks.map((b) => (
          <BlockRow key={b.ref} p={p} date={date} b={b} now={now?.ref === b.ref} past={isToday ? b.end <= nowMin : date < p.today} open={openRef === b.ref} onToggle={() => setOpenRef(openRef === b.ref ? null : b.ref)} />
        ))}
      </ol>
      {!day.blocks.length && <p class="empty">Nothing planned for this day.</p>}

      {day.skipped.length > 0 && (
        <div class="card cal-skipped">
          <h3>Taken off this day</h3>
          <ul>
            {day.skipped.map((b) => (
              <li key={b.ref}>
                <span><strong>{b.title}</strong> <span class="muted">{range(b)}</span></span>
                <button class="btn ghost small" onClick={() => void p.edit(date, b.ref, 'restore')}>Bring back</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function BlockRow({ p, date, b, now, past, open, onToggle }: { p: P; date: string; b: DayBlock; now: boolean; past: boolean; open: boolean; onToggle: () => void }) {
  const app = useApp()
  const st = statusOf(p.s, date, b.ref)
  const reason = p.s.statuses.get(`${date}|${b.ref}`)?.reason
  const track = trackable(b)
  const item = b.source === 'item' ? p.s.items.find((i) => i.itemId === b.ref) : undefined
  const [start, setStart] = useState(fromMin(b.start))
  const [end, setEnd] = useState(fromMin(b.end % 1440))
  const [askReason, setAskReason] = useState(false)
  const cls = ['block', `cat-${b.category}`, now ? 'now' : '', past ? 'past' : '', st ? `st-${st}` : ''].filter(Boolean).join(' ')
  const mark = (s: Status) => {
    if (st === s) { void p.setStatus(date, b.ref, null); return }
    if (s === 'skipped') { setAskReason(true); return }
    void p.setStatus(date, b.ref, s)
  }
  const validTime = /^\d\d:\d\d$/.test(start) && /^\d\d:\d\d$/.test(end) && (toMin(end) > toMin(start) || end === '00:00')
  const study = STUDY.includes(b.category)
  return (
    <li class={cls}>
      <div class="block-main">
        <button class="block-open" aria-expanded={open} onClick={onToggle}>
          <span class="block-time">{clock(b.start)}<small>{clock(b.end)}</small></span>
          <span class="block-text">
            <strong>{b.title}</strong>
            <span class="block-meta">
              {now && <span class="now-tag">Now</span>}
              {b.source === 'item' ? 'Added' : CATEGORY_LABEL[b.category]}{b.edited ? ' · changed today' : ''}{st ? ` · ${STATUS_LABEL[st]}${reason ? `: ${reason}` : ''}` : ''}
            </span>
            {b.note && <span class="block-note">{b.note}</span>}
          </span>
        </button>
        {track && (
          <div class="marks" role="group" aria-label={`Mark ${b.title}`}>
            <button class={st === 'done' ? 'pmark on done' : 'pmark'} aria-pressed={st === 'done'} aria-label="Done" title="Done" onClick={() => mark('done')}><Icon name="check" size={18} /></button>
            <button class={st === 'partial' ? 'pmark on partial' : 'pmark'} aria-pressed={st === 'partial'} aria-label="Partly done" title="Partly done" onClick={() => mark('partial')}>½</button>
            <button class={st === 'skipped' ? 'pmark on skipped' : 'pmark'} aria-pressed={st === 'skipped'} aria-label="Skipped" title="Skipped" onClick={() => mark('skipped')}><Icon name="close" size={16} /></button>
          </div>
        )}
      </div>
      {askReason && (
        <div class="block-more" role="group" aria-label="Why was it skipped?">
          <p class="small-note">Why? (optional, it helps you plan better)</p>
          <div class="chips">
            {SKIP_REASONS.map((r) => <button key={r} class="chip" onClick={() => { setAskReason(false); void p.setStatus(date, b.ref, 'skipped', r) }}>{r}</button>)}
            <button class="chip" onClick={() => { setAskReason(false); void p.setStatus(date, b.ref, 'skipped') }}>Skip the reason</button>
          </div>
        </div>
      )}
      {open && (
        <div class="block-more">
          {b.course && <p class="small-note">{b.course}</p>}
          {study && (app.data?.recallDue.length ?? 0) > 0 && (
            <div class="row tight">
              <button class="btn primary small" onClick={() => { app.setCourseNav({ recall: app.data!.recallDue.slice(0, 30) }); app.go('courserecall') }}>
                <Icon name="layers" size={18} />Course review ({app.data!.recallDue.length} due)
              </button>
            </div>
          )}
          {study && b.subject && (
            <div class="row tight">
              <button class="btn ghost small" onClick={() => { app.setSetupPreset({ kind: 'filter', subjects: [b.subject!] }); app.go('setup') }}>Practice {subjectName(b.subject)} questions</button>
              <button class="btn ghost small" onClick={() => { app.setNotesSubject(b.subject!); app.go('notes') }}>{subjectName(b.subject)} notes</button>
            </div>
          )}
          {b.source === 'item' && item && (
            <>
              <p class="small-note">Added by you for {dateShort(date)}.</p>
              <div class="time-edit">
                <label class="field">Start<input type="time" value={start} onInput={(e) => setStart((e.target as HTMLInputElement).value)} /></label>
                <label class="field">End<input type="time" value={end} onInput={(e) => setEnd((e.target as HTMLInputElement).value)} /></label>
              </div>
              <div class="row tight">
                <button class="btn primary small" disabled={!validTime} onClick={() => void p.updateItem(item, { start, end: end === '00:00' ? '24:00' : end })}>Save time</button>
                <button class="btn danger small" onClick={() => void p.updateItem(item, { deleted: true })}>Delete activity</button>
              </div>
            </>
          )}
          {b.source === 'template' && (
            <>
              <p class="small-note">Change it for {dateShort(date)} only. Your weekly schedule stays the same.</p>
              <div class="time-edit">
                <label class="field">Start<input type="time" value={start} onInput={(e) => setStart((e.target as HTMLInputElement).value)} /></label>
                <label class="field">End<input type="time" value={end} onInput={(e) => setEnd((e.target as HTMLInputElement).value)} /></label>
              </div>
              <div class="row tight">
                <button class="btn primary small" disabled={!validTime} onClick={() => void p.edit(date, b.ref, 'time', start, end === '00:00' ? '24:00' : end)}>Save time</button>
                <button class="btn ghost small" onClick={() => void p.edit(date, b.ref, 'skip')}>Remove from this day</button>
                {b.edited && <button class="btn ghost small" onClick={() => void p.edit(date, b.ref, 'restore')}>Back to usual time</button>}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  )
}

/** Blocks shown in the compact week and month views. */
const headline = (b: DayBlock) => b.category === 'class' || b.source === 'item' || b.category === 'mock' || b.category === 'leisure' || b.category === 'chore'

function WeekView({ s, date, today, onOpen }: { s: PlannerState; date: string; today: string; onOpen: (d: string) => void }) {
  const days = weekDates(weekStart(date)).map((d) => dayPlan(s, d))
  const totals = days.reduce((a, d) => { const p = dayProgress(s, d); return { planned: a.planned + p.studyPlanned, done: a.done + p.studyDone } }, { planned: 0, done: 0 })
  return (
    <>
      <p class="muted cal-week-sum">{hours(totals.planned)} of study planned this week{totals.done ? ` · ${hours(totals.done)} done` : ''}</p>
      <ol class="week-grid" aria-label="Days this week">
        {days.map((d) => <WeekDay key={d.date} s={s} day={d} today={today} onOpen={onOpen} />)}
      </ol>
    </>
  )
}

function WeekDay({ s, day, today, onOpen }: { s: PlannerState; day: Day; today: string; onOpen: (d: string) => void }) {
  const prog = dayProgress(s, day)
  const study = day.blocks.filter((b) => STUDY.includes(b.category)).reduce((a, b) => a + b.end - b.start, 0)
  const past = day.date < today
  return (
    <li class={['wday', day.date === today ? 'is-today' : '', `dt-${day.dayType}`].join(' ')}>
      <button onClick={() => onOpen(day.date)} aria-label={`${dateLong(day.date)}, ${DAY_TYPE_LABEL[day.dayType]}. Open day`}>
        <span class="wday-head">
          <strong>{parseLocalDate(day.date).toLocaleDateString('en-PH', { weekday: 'short' })}</strong>
          <span>{parseLocalDate(day.date).getDate()}</span>
          {day.dayType !== 'regular' && <span class="dt-tag">{DAY_TYPE_LABEL[day.dayType]}</span>}
        </span>
        <ul class="wday-blocks">
          {day.blocks.filter(headline).map((b) => (
            <li key={b.ref} class={`cat-${b.category}`}><span>{clock(b.start)}</span> {b.title}</li>
          ))}
        </ul>
        <span class="wday-foot">
          {hours(study)} study{(past || day.date === today) && prog.tracked ? ` · ${Math.round(prog.percent * 100)}% done` : ''}
        </span>
      </button>
    </li>
  )
}

function MonthView({ s, date, today, onOpen }: { s: PlannerState; date: string; today: string; onOpen: (d: string) => void }) {
  const first = `${date.slice(0, 7)}-01`
  const start = weekStart(first)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const rows = cells.slice(35).every((c) => c.slice(0, 7) !== date.slice(0, 7)) ? cells.slice(0, 35) : cells
  const t = s.template
  const examStart = examPeriodStart(t)
  const streak = planStreak(s, today)
  return (
    <>
      <div class="month" role="grid" aria-label={monthTitle(date)}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => <span key={w} class="mhead" role="columnheader">{w}</span>)}
        {rows.map((c) => {
          const day = dayPlan(s, c)
          const prog = dayProgress(s, day)
          const wk = termWeek(t, c)
          const inTerm = wk >= 1 && wk <= t.termWeeks
          const exams = c >= examStart && c < addDays(examStart, 14)
          const shown = c <= today && prog.tracked > 0 && (prog.done + prog.partial + prog.skipped) > 0
          const cls = ['mcell', c.slice(0, 7) !== date.slice(0, 7) ? 'other' : '', c === today ? 'is-today' : '', inTerm ? 'term' : '', exams ? 'exams' : '', `dt-${day.dayType}`].filter(Boolean).join(' ')
          return (
            <button key={c} role="gridcell" class={cls} onClick={() => onOpen(c)} aria-label={`${dateLong(c)}${day.dayType !== 'regular' ? `, ${DAY_TYPE_LABEL[day.dayType]}` : ''}${shown ? `, ${Math.round(prog.percent * 100)}% done` : ''}`}>
              <span class="mnum">{parseLocalDate(c).getDate()}</span>
              {day.dayType !== 'regular' && <span class="mtype">{DAY_TYPE_LABEL[day.dayType].split(' ')[0]}</span>}
              {shown && <span class="mbar"><span style={{ width: `${Math.round(prog.percent * 100)}%` }} /></span>}
            </button>
          )
        })}
      </div>
      <div class="legend month-legend">
        <span><i class="sw term" />{t.termName} (weeks 1–{t.termWeeks})</span>
        <span><i class="sw exams" />Exam period (about {dateShort(examStart)})</span>
        <span><i class="sw done" />Share of the plan done</span>
      </div>
      {streak > 0 && <p class="muted">{streak}-day streak of following at least 70% of your plan.</p>}
    </>
  )
}

/** Whether today's kind of day has been chosen yet (the morning plan step is done). */
export function planned(s: PlannerState, date: string) { return s.dayTypes.has(date) }

const PLAN_CHOICES: { t: DayType; label: string; help: string }[] = [
  { t: 'regular', label: 'Class day', help: 'My usual class schedule' },
  { t: 'normal', label: 'No classes', help: 'Routine and study at home' },
  { t: 'exam', label: 'Exam day', help: 'Light review, the exam, rest' },
  { t: 'rest', label: 'Rest day', help: 'Meals, rest, a short review' },
]

/** The first thing each morning: what kind of day is it, and does anything need to go in the schedule? */
function PlanYourDay({ date }: { date: string }) {
  const app = useApp()
  const p = usePlanner()
  const tomorrow = date !== p.today
  const when = tomorrow ? 'tomorrow' : 'today'
  const guess = dayPlan(p.s, date)
  const [type, setType] = useState<DayType | null>(null)
  const [adding, setAdding] = useState(false)
  const chosen = type ?? guess.dayType
  const preview = type ? dayPlan({ ...p.s, dayTypes: new Map([...p.s.dayTypes, [date, type]]) }, date) : guess
  const mins = tomorrow ? 0 : p.nowMin()
  const coming = preview.blocks.filter((b) => b.end > mins && b.category !== 'sleep')
  const ahead = p.s.items.filter((i) => i.date === date && i.itemKind === 'event')
  const confirm = () => void p.planDay(date, chosen)
  const hasClass = guess.blocks.some((b) => b.category === 'class')
  if (!type) {
    return (
      <section class="card plan-day" aria-labelledby="plan-day-h">
        <h3 id="plan-day-h">{tomorrow ? 'Plan tomorrow tonight' : 'Plan your day'}</h3>
        <p class="muted">{dateLong(date)}. {hasClass ? `Your schedule says classes ${when}: ${guess.blocks.filter((b) => b.category === 'class').map((b) => b.course ?? b.title).join(', ')}.` : `No classes on your schedule ${when}.`} Is it a class day {when}?</p>
        {ahead.length > 0 && <AheadList items={ahead} />}
        <div class="plan-choices">
          {PLAN_CHOICES.map((c) => (
            <button key={c.t} class={c.t === guess.dayType ? 'plan-choice suggested' : 'plan-choice'} onClick={() => setType(c.t)}>
              <strong>{c.label}</strong><span>{c.help}</span>
            </button>
          ))}
        </div>
      </section>
    )
  }
  return (
    <section class="card plan-day" aria-labelledby="plan-day-h">
      <h3 id="plan-day-h">{DAY_TYPE_LABEL[chosen]}: here's {tomorrow ? 'tomorrow' : 'your day'}</h3>
      <ol class="plan-preview" aria-label={tomorrow ? 'Tomorrow' : 'The rest of today'}>
        {coming.slice(0, 14).map((b) => <li key={b.ref} class={`cat-${b.category}${b.source === 'item' ? ' added' : ''}`}><span>{clock(b.start)}</span> {b.title}{b.source === 'item' && <em> (added)</em>}</li>)}
        {coming.length > 14 && <li class="muted">and {coming.length - 14} more</li>}
        {!coming.length && <li class="muted">Nothing else planned {when}.</li>}
      </ol>
      <p>Going with your usual routine, or is there something to fit in?</p>
      {adding
        ? <AddActivity p={{ ...p, s: { ...p.s, dayTypes: new Map([...p.s.dayTypes, [date, chosen]]) } }} date={date} fixedDate startAt={tomorrow ? 9 * 60 : undefined} onDone={() => setAdding(false)} />
        : (
          <div class="row tight">
            <button class="btn primary small" onClick={confirm}>{tomorrow ? 'Save plan for tomorrow' : 'Usual routine, let\'s go'}</button>
            <button class="btn ghost small" onClick={() => setAdding(true)}><Icon name="plus" size={18} />Add something</button>
            <button class="btn ghost small" onClick={() => setType(null)}>Back</button>
          </div>
        )}
      {!adding && ahead.length > 0 && <p class="muted small-note">Added for {when}: {ahead.map((i) => i.title).join(', ')}.</p>}
      <button class="linkish" onClick={() => { confirm(); openCalendarOn(date); app.go('calendar') }}>Edit the full {tomorrow ? 'day' : 'day'} in the calendar</button>
    </section>
  )
}

/** Activities added ahead of time for a day: the reminder you see when that day comes. */
function AheadList({ items }: { items: CalItemEvent[] }) {
  const sorted = [...items].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))
  return (
    <div class="ahead" role="note">
      <Icon name="flag" size={18} />
      <p><strong>Don't forget:</strong> {sorted.map((i) => `${i.title}${i.start ? ` at ${clock(toMin(i.start))}` : ''}`).join(' · ')}</p>
    </div>
  )
}

/** From this hour, the Study page offers to plan tomorrow. */
export const EVENING = 18

/** Today's schedule at a glance, for the Study page. */
export function TodayPlan() {
  const app = useApp()
  const d = app.data!
  const s = useMemo(() => plannerState(d.events), [d.events])
  if (!planned(s, d.today)) return <PlanYourDay date={d.today} />
  const tomorrow = addDays(d.today, 1)
  const evening = app.now().getHours() >= EVENING
  return (
    <>
      <TodaySummary s={s} />
      {evening && !planned(s, tomorrow) && <PlanYourDay date={tomorrow} />}
      {evening && planned(s, tomorrow) && <p class="muted small-note tomorrow-set">Tomorrow is planned: {DAY_TYPE_LABEL[dayTypeOf(s, tomorrow)]}. <button class="linkish" onClick={() => { openCalendarOn(tomorrow); app.go('calendar') }}>See or change it</button></p>}
    </>
  )
}

function TodaySummary({ s }: { s: PlannerState }) {
  const app = useApp()
  const d = app.data!
  const day = dayPlan(s, d.today)
  const t = app.now()
  const mins = t.getHours() * 60 + t.getMinutes()
  const { now, next } = nowAndNext(day, mins)
  const prog = dayProgress(s, day)
  const ahead = s.items.filter((i) => i.date === d.today && i.itemKind === 'event' && (!i.end || toMin(i.end) > mins))
  const openDay = () => { openCalendarOn(d.today); app.go('calendar') }
  return (
    <section class="card today-plan" aria-labelledby="today-plan-h">
      <div class="today-plan-head">
        <h3 id="today-plan-h">Today's schedule</h3>
        <span class="muted">{DAY_TYPE_LABEL[day.dayType]}</span>
      </div>
      {ahead.length > 0 && <AheadList items={ahead} />}
      {now && <p class="tp-now"><span class="now-tag">Now</span> <strong>{now.title}</strong> <span class="muted">until {clock(now.end)}</span></p>}
      {next && <p class="tp-next"><span class="muted">Next</span> <strong>{next.title}</strong> <span class="muted">at {clock(next.start)}</span></p>}
      {!now && !next && <p class="muted">Nothing else planned today.</p>}
      {prog.tracked > 0 && <p class="muted small-note">{prog.done} of {prog.tracked} done today{prog.studyPlanned ? ` · ${hours(prog.studyDone)} of ${hours(prog.studyPlanned)} study` : ''}</p>}
      <div class="row tight">
        <button class="btn ghost small" onClick={openDay}><Icon name="calendar" size={18} />Open today's plan</button>
        <button class="btn ghost small" onClick={() => { openCalendarOn(d.today, 'day', true); app.go('calendar') }}><Icon name="plus" size={18} />Add an activity</button>
      </div>
    </section>
  )
}
