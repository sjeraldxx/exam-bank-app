import { addDays, parseLocalDate } from '../domain/config'
import type { BlockEditEvent, BlockStatusEvent, CalItemEvent, Event, SubjectCode } from '../domain/types'
import { DEFAULT_TEMPLATE } from './defaultTemplate'
import { FLEXIBLE, fromMin, STUDY, toMin, type Category, type DayBlock, type DayType, type Template, type TemplateBlock } from './types'

export const weekday = (date: string) => parseLocalDate(date).getDay()
/** Monday of the week containing the date. */
export const weekStart = (date: string) => addDays(date, -((weekday(date) + 6) % 7))
export const weekDates = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

export function currentTemplate(events: Event[]): Template {
  let latest: { at: string; t: Template } | null = null
  for (const e of events) if (e.kind === 'template' && (!latest || latest.at <= e.at)) latest = { at: e.at, t: e.template }
  return latest?.t ?? DEFAULT_TEMPLATE
}

/** Week of the term (1-based); 0 before the term; above termWeeks during the exam period and after. */
export function termWeek(t: Template, date: string): number {
  const days = Math.round((parseLocalDate(date).getTime() - parseLocalDate(t.termStart).getTime()) / 86400000)
  return days < 0 ? 0 : Math.floor(days / 7) + 1
}
export const examPeriodStart = (t: Template) => addDays(t.termStart, t.termWeeks * 7)

/** Latest event per key. */
function latestBy<T extends { at: string }>(items: T[], key: (x: T) => string): Map<string, T> {
  const out = new Map<string, T>()
  for (const x of items) {
    const k = key(x)
    const prev = out.get(k)
    if (!prev || prev.at <= x.at) out.set(k, x)
  }
  return out
}

/** Everything the planner reads from the event log, grouped once. */
export interface PlannerState {
  template: Template
  dayTypes: Map<string, DayType>
  edits: Map<string, BlockEditEvent> // date|ref
  items: CalItemEvent[] // live (not deleted)
  statuses: Map<string, BlockStatusEvent> // date|ref
}
export const key = (date: string, ref: string) => `${date}|${ref}`

export function plannerState(events: Event[]): PlannerState {
  const dayTypes = new Map<string, DayType>()
  for (const [d, e] of latestBy(events.filter((e) => e.kind === 'daytype') as Extract<Event, { kind: 'daytype' }>[], (e) => e.date)) dayTypes.set(d, e.dayType)
  const edits = latestBy(events.filter((e): e is BlockEditEvent => e.kind === 'blockedit'), (e) => key(e.date, e.ref))
  const items = [...latestBy(events.filter((e): e is CalItemEvent => e.kind === 'calitem'), (e) => e.itemId).values()].filter((x) => !x.deleted)
  const statuses = latestBy(events.filter((e): e is BlockStatusEvent => e.kind === 'blockstatus'), (e) => key(e.date, e.ref))
  return { template: currentTemplate(events), dayTypes, edits, items, statuses }
}

export const dayTypeOf = (s: PlannerState, date: string): DayType => s.dayTypes.get(date) ?? 'regular'

/** Template blocks that apply to a date before one-day edits. */
export function templateBlocksFor(t: Template, dayType: DayType, date: string): TemplateBlock[] {
  const wd = weekday(date)
  const wk = termWeek(t, date)
  return t.days[dayType].filter((b) => b.weekdays.includes(wd) && (!b.weeks || (wk >= b.weeks[0] && wk <= b.weeks[1])))
}

/** In the last two weeks of the term, evening reviews should reach back to earlier topics too. */
const FINAL_NOTE = 'Final weeks: include earlier topics, not just today.'

export interface Day { date: string; dayType: DayType; week: number; blocks: DayBlock[]; skipped: DayBlock[]; tasks: CalItemEvent[]; weekTasks: CalItemEvent[] }

export function dayPlan(s: PlannerState, date: string): Day {
  const t = s.template
  const dayType = dayTypeOf(s, date)
  const week = termWeek(t, date)
  const blocks: DayBlock[] = []
  const skipped: DayBlock[] = []
  for (const b of templateBlocksFor(t, dayType, date)) {
    const e = s.edits.get(key(date, b.id))
    let start = toMin(b.start)
    let end = toMin(b.end)
    if (end <= start) end += 1440
    const block: DayBlock = {
      ref: b.id, source: 'template', title: b.title, start, end, category: b.category, subject: b.subject, course: b.course, alert: b.alert,
      note: b.note ?? (b.category === 'review' && dayType === 'regular' && week >= t.termWeeks - 1 && week <= t.termWeeks ? FINAL_NOTE : undefined),
    }
    if (e?.action === 'skip') { skipped.push(block); continue }
    if (e?.action === 'time' && e.start && e.end) {
      block.start = toMin(e.start)
      block.end = toMin(e.end) <= block.start ? toMin(e.end) + 1440 : toMin(e.end)
      block.edited = true
    }
    blocks.push(block)
  }
  for (const it of s.items) {
    if (it.itemKind !== 'event' || it.date !== date || !it.start || !it.end) continue
    const start = toMin(it.start)
    let end = toMin(it.end)
    if (end <= start) end += 1440
    blocks.push({ ref: it.itemId, source: 'item', title: it.title, start, end, category: it.category ?? 'free', subject: it.subject, alert: it.alert })
  }
  blocks.sort((a, b) => a.start - b.start || a.end - b.end)
  const ws = weekStart(date)
  return {
    date, dayType, week, blocks, skipped,
    tasks: s.items.filter((i) => i.itemKind === 'task' && (i.scope ?? 'day') === 'day' && i.date === date),
    weekTasks: s.items.filter((i) => i.itemKind === 'task' && i.scope === 'week' && weekStart(i.date) === ws),
  }
}

/** Blocks worth ticking off: classes, study, exercise, chores and your own events. Routine, meals, commute and sleep are not tracked. */
export const trackable = (b: DayBlock) => b.source === 'item' || ['class', 'exercise', 'chore', ...STUDY].includes(b.category)

export type Status = 'done' | 'partial' | 'skipped'
export const statusOf = (s: PlannerState, date: string, ref: string): Status | null => s.statuses.get(key(date, ref))?.status ?? null

export interface DayProgress { tracked: number; done: number; partial: number; skipped: number; open: number; percent: number; studyPlanned: number; studyDone: number }

/** Done counts fully, partly done counts half. Study minutes count blocks in study categories. */
export function dayProgress(s: PlannerState, day: Day): DayProgress {
  const tracked = day.blocks.filter(trackable)
  let done = 0, partial = 0, skipped = 0, studyPlanned = 0, studyDone = 0
  for (const b of tracked) {
    const st = statusOf(s, day.date, b.ref)
    const mins = b.end - b.start
    const study = STUDY.includes(b.category)
    if (study) studyPlanned += mins
    if (st === 'done') { done++; if (study) studyDone += mins }
    else if (st === 'partial') { partial++; if (study) studyDone += mins / 2 }
    else if (st === 'skipped') skipped++
  }
  const tasks = [...day.tasks]
  const tasksDone = tasks.filter((t) => statusOf(s, day.date, t.itemId) === 'done').length
  const total = tracked.length + tasks.length
  const score = done + partial / 2 + tasksDone
  return { tracked: total, done: done + tasksDone, partial, skipped, open: total - done - tasksDone - partial - skipped, percent: total ? score / total : 0, studyPlanned, studyDone }
}

/** Consecutive days up to yesterday (today counts once it reaches the bar) with at least `bar` of the plan done. */
export function planStreak(s: PlannerState, today: string, bar = 0.7): number {
  let n = 0
  const todayP = dayProgress(s, dayPlan(s, today))
  if (todayP.tracked && todayP.percent >= bar) n++
  for (let d = addDays(today, -1), i = 0; i < 366; d = addDays(d, -1), i++) {
    const p = dayProgress(s, dayPlan(s, d))
    if (!p.tracked) continue
    if (p.percent >= bar) n++
    else break
  }
  return n
}

export interface SubjectMinutes { subject: SubjectCode | 'other'; planned: number; done: number }

/** Study minutes planned and done per subject over a range of dates. */
export function studyBySubject(s: PlannerState, dates: string[]): SubjectMinutes[] {
  const m = new Map<SubjectCode | 'other', SubjectMinutes>()
  for (const date of dates) {
    const day = dayPlan(s, date)
    for (const b of day.blocks) {
      if (!STUDY.includes(b.category)) continue
      const k = b.subject ?? 'other'
      const row = m.get(k) ?? { subject: k, planned: 0, done: 0 }
      const mins = b.end - b.start
      row.planned += mins
      const st = statusOf(s, date, b.ref)
      if (st === 'done') row.done += mins
      else if (st === 'partial') row.done += mins / 2
      m.set(k, row)
    }
  }
  return [...m.values()].sort((a, b) => b.planned - a.planned)
}

export interface Shift { ref: string; title: string; from: [number, number]; to: [number, number] | null }
export interface ShiftPlan { shifts: Shift[]; conflicts: DayBlock[] }

/**
 * Makes room for something new from start to end. Flexible blocks (study, free time, chores) that overlap it
 * move to just after it, pushing later flexible blocks along; anything pushed past the day's lights-out is
 * shortened, or dropped if no time is left. Fixed blocks (classes, meals, commute, sleep) never move; they are
 * reported as conflicts so you can decide.
 */
export function makeRoom(blocks: DayBlock[], start: number, end: number): ShiftPlan {
  const flexible = (b: DayBlock) => b.source === 'template' && FLEXIBLE.includes(b.category as Category)
  const conflicts = blocks.filter((b) => !flexible(b) && b.start < end && b.end > start && b.category !== 'routine')
  const sleep = blocks.find((b) => b.category === 'sleep')
  const limit = sleep ? sleep.start : 24 * 60
  const fixed = blocks.filter((b) => !flexible(b)).map((b) => [b.start, b.end] as [number, number])
  fixed.push([start, end])
  const shifts: Shift[] = []
  let cursor = end
  const moving = blocks.filter((b) => flexible(b) && b.end > start).sort((a, b) => a.start - b.start || a.end - b.end)
  for (const b of moving) {
    const len = b.end - b.start
    let ns = Math.max(b.start, cursor)
    // Jump past any fixed block (or the new item) that the block would overlap.
    for (let guard = 0; guard < 50; guard++) {
      const hit = fixed.find(([fs, fe]) => ns < fe && ns + len > fs)
      if (!hit) break
      ns = hit[1]
    }
    const ne = Math.min(ns + len, limit)
    if (ne - ns < 15) { shifts.push({ ref: b.ref, title: b.title, from: [b.start, b.end], to: null }); continue }
    if (ns !== b.start || ne !== b.end) shifts.push({ ref: b.ref, title: b.title, from: [b.start, b.end], to: [ns, ne] })
    cursor = ne
  }
  return { shifts, conflicts }
}

/** The block-edit events that apply a shift plan on a date. */
export const shiftEdits = (plan: ShiftPlan, date: string) =>
  plan.shifts.map((x) => (x.to ? { date, ref: x.ref, action: 'time' as const, start: fromMin(x.to[0]), end: fromMin(x.to[1]) } : { date, ref: x.ref, action: 'skip' as const }))

/** The block on now, and the next one. */
export function nowAndNext(day: Day, minutes: number): { now: DayBlock | null; next: DayBlock | null } {
  const now = day.blocks.find((b) => b.start <= minutes && b.end > minutes) ?? null
  const next = day.blocks.find((b) => b.start > minutes) ?? null
  return { now, next }
}

/**
 * Reminders due now: blocks with a reminder whose time (start minus the reminder minutes) has come, up to 10
 * minutes after the block starts. Activities you added always remind you; routine blocks only when `routine` is on.
 * Blocks already marked, and ones in `fired`, are left out.
 */
export function dueReminders(s: PlannerState, day: Day, minutes: number, routine: boolean, fired: Set<string>): DayBlock[] {
  return day.blocks.filter((b) => {
    if (b.alert === undefined || (b.source === 'template' && !routine)) return false
    if (statusOf(s, day.date, b.ref)) return false
    if (fired.has(reminderKey(day.date, b))) return false
    return minutes >= b.start - b.alert && minutes < b.start + 10
  })
}
export const reminderKey = (date: string, b: DayBlock) => `${date}|${b.ref}|${b.start}`
