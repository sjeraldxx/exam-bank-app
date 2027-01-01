import { describe, expect, it } from 'vitest'
import { DEFAULT_TEMPLATE } from '../../src/planner/defaultTemplate'
import {
  dayPlan, dayProgress, examPeriodStart, makeRoom, nowAndNext, planStreak, plannerState, shiftEdits, studyBySubject, termWeek, weekStart,
} from '../../src/planner/engine'
import { clock, toMin, type DayType } from '../../src/planner/types'
import type { Event } from '../../src/domain/types'

let n = 0
const ev = (e: Record<string, unknown>): Event => ({ id: `e${n++}`, at: `2027-01-0${(n % 9) + 1}T00:00:${String(n % 60).padStart(2, '0')}Z`, device: 'd', ...e }) as Event
const seq = (list: Record<string, unknown>[]): Event[] => list.map((e, i) => ({ id: `s${i}`, at: `2027-01-01T00:${String(i).padStart(2, '0')}:00Z`, device: 'd', ...e }) as Event)

describe('default template', () => {
  it('has no overlapping blocks on any day type and weekday', () => {
    for (const dt of ['regular', 'normal', 'exam', 'rest'] as DayType[]) {
      for (let d = 0; d < 7; d++) {
        for (const week of [1, 7]) {
          const date = `2027-01-${String(4 + (week - 1) * 7 + ((d + 6) % 7)).padStart(2, '0')}`
          const s = plannerState(seq([{ kind: 'daytype', date, dayType: dt }]))
          const blocks = dayPlan(s, date).blocks
          for (let i = 1; i < blocks.length; i++) expect(blocks[i].start, `${dt} ${date} ${blocks[i].title}`).toBeGreaterThanOrEqual(blocks[i - 1].end)
        }
      }
    }
  })

  it('puts the classes on the right days and times', () => {
    const s = plannerState([])
    const classes = (date: string) => dayPlan(s, date).blocks.filter((b) => b.category === 'class').map((b) => `${clock(b.start)}-${clock(b.end)} ${b.subject ?? '-'}`)
    expect(classes('2027-01-04')).toEqual(['7:30 am-5 pm PCM'])
    expect(classes('2027-01-05')).toEqual(['7 am-2 pm PEDIA', '2 pm-6 pm PHARMA'])
    expect(classes('2027-01-06')).toEqual(['8 am-5 pm IM'])
    expect(classes('2027-01-07')).toEqual(['10 am-12 nn -', '1 pm-5 pm MICRO'])
    expect(classes('2027-01-08')).toEqual(['8 am-5 pm OB'])
    expect(classes('2027-01-09')).toEqual([])
  })

  it('keeps pickleball on Friday, laundry on Saturday and lights out at 11 pm', () => {
    const s = plannerState([])
    expect(dayPlan(s, '2027-01-08').blocks.find((b) => b.title === 'Pickleball')).toMatchObject({ start: toMin('22:00'), end: 1440 })
    expect(dayPlan(s, '2027-01-09').blocks.some((b) => b.title.startsWith('Laundry'))).toBe(true)
    for (const date of ['2027-01-04', '2027-01-09', '2027-01-10']) expect(dayPlan(s, date).blocks.find((b) => b.category === 'sleep')?.start).toBe(toMin('23:00'))
  })

  it('swaps Saturday afternoon for a mock block in weeks 7 and 8 and flags cumulative reviews', () => {
    const s = plannerState([])
    expect(dayPlan(s, '2027-01-09').blocks.some((b) => b.category === 'mock')).toBe(false)
    const wk7 = dayPlan(s, '2027-02-20')
    expect(wk7.week).toBe(7)
    expect(wk7.blocks.some((b) => b.category === 'mock')).toBe(true)
    expect(dayPlan(s, '2027-02-15').blocks.find((b) => b.ref === 'mon-rev')?.note).toMatch(/earlier topics/)
    expect(dayPlan(s, '2027-01-04').blocks.find((b) => b.ref === 'mon-rev')?.note).toBeUndefined()
  })
})

describe('term', () => {
  it('counts weeks from the term start', () => {
    expect(termWeek(DEFAULT_TEMPLATE, '2027-01-03')).toBe(0)
    expect(termWeek(DEFAULT_TEMPLATE, '2027-01-04')).toBe(1)
    expect(termWeek(DEFAULT_TEMPLATE, '2027-01-10')).toBe(1)
    expect(termWeek(DEFAULT_TEMPLATE, '2027-01-11')).toBe(2)
    expect(examPeriodStart(DEFAULT_TEMPLATE)).toBe('2027-03-01')
    expect(weekStart('2027-01-10')).toBe('2027-01-04')
  })
})

describe('day changes', () => {
  it('uses the latest day type for a date', () => {
    const s = plannerState(seq([{ kind: 'daytype', date: '2027-01-06', dayType: 'rest' }, { kind: 'daytype', date: '2027-01-06', dayType: 'normal' }]))
    const d = dayPlan(s, '2027-01-06')
    expect(d.dayType).toBe('normal')
    expect(d.blocks.some((b) => b.category === 'class')).toBe(false)
  })

  it('skips, retimes and restores a block for one day only', () => {
    const s1 = plannerState(seq([{ kind: 'blockedit', date: '2027-01-04', ref: 'mon-bank', action: 'skip' }]))
    expect(dayPlan(s1, '2027-01-04').blocks.some((b) => b.ref === 'mon-bank')).toBe(false)
    expect(dayPlan(s1, '2027-01-04').skipped.map((b) => b.ref)).toEqual(['mon-bank'])
    expect(dayPlan(s1, '2027-01-11').blocks.some((b) => b.ref === 'mon-bank')).toBe(true)

    const s2 = plannerState(seq([
      { kind: 'blockedit', date: '2027-01-04', ref: 'mon-rev', action: 'time', start: '19:30', end: '20:15' },
    ]))
    expect(dayPlan(s2, '2027-01-04').blocks.find((b) => b.ref === 'mon-rev')).toMatchObject({ start: toMin('19:30'), end: toMin('20:15'), edited: true })

    const s3 = plannerState(seq([
      { kind: 'blockedit', date: '2027-01-04', ref: 'mon-rev', action: 'skip' },
      { kind: 'blockedit', date: '2027-01-04', ref: 'mon-rev', action: 'restore' },
    ]))
    expect(dayPlan(s3, '2027-01-04').blocks.find((b) => b.ref === 'mon-rev')?.edited).toBeUndefined()
  })

  it('adds events and tasks and hides deleted ones', () => {
    const s = plannerState(seq([
      { kind: 'calitem', itemId: 'a', itemKind: 'event', date: '2027-01-04', title: 'Group study', start: '20:00', end: '21:00' },
      { kind: 'calitem', itemId: 'b', itemKind: 'task', date: '2027-01-04', title: 'Print trans' },
      { kind: 'calitem', itemId: 'c', itemKind: 'task', date: '2027-01-06', scope: 'week', title: 'Finish IM module' },
      { kind: 'calitem', itemId: 'b', itemKind: 'task', date: '2027-01-04', title: 'Print trans', deleted: true },
    ]))
    const d = dayPlan(s, '2027-01-04')
    expect(d.blocks.find((b) => b.ref === 'a')).toMatchObject({ source: 'item', start: 1200 })
    expect(d.tasks).toEqual([])
    expect(d.weekTasks.map((t) => t.title)).toEqual(['Finish IM module'])
    expect(dayPlan(s, '2027-01-11').weekTasks).toEqual([])
  })
})

describe('tracking', () => {
  it('scores done, partly done and skipped, ignoring routine blocks', () => {
    const date = '2027-01-04'
    const base = dayProgress(plannerState([]), dayPlan(plannerState([]), date))
    expect(base.tracked).toBe(6) // exercise, recall, FCH2, review, preview, question bank
    const s = plannerState(seq([
      { kind: 'blockstatus', date, ref: 'mon-fch', status: 'done' },
      { kind: 'blockstatus', date, ref: 'mon-rev', status: 'partial' },
      { kind: 'blockstatus', date, ref: 'mon-bank', status: 'skipped', reason: 'Too tired' },
      { kind: 'blockstatus', date, ref: 'wk-exercise', status: 'done' },
      { kind: 'blockstatus', date, ref: 'wk-exercise', status: null },
    ]))
    const p = dayProgress(s, dayPlan(s, date))
    expect(p).toMatchObject({ done: 1, partial: 1, skipped: 1, open: 3 })
    expect(p.percent).toBeCloseTo(1.5 / 6)
    expect(p.studyDone).toBe(30)
  })

  it('counts a streak of days that reached the bar', () => {
    const doneAll = (date: string) => {
      const d = dayPlan(plannerState([]), date)
      return d.blocks.map((b) => ({ kind: 'blockstatus', date, ref: b.ref, status: 'done' }))
    }
    const s = plannerState(seq([...doneAll('2027-01-04'), ...doneAll('2027-01-05')]))
    expect(planStreak(s, '2027-01-06')).toBe(2)
    expect(planStreak(s, '2027-01-07')).toBe(0)
  })

  it('totals study minutes by subject', () => {
    const date = '2027-01-05'
    const s = plannerState(seq([{ kind: 'blockstatus', date, ref: 'tue-rev1', status: 'done' }]))
    const rows = studyBySubject(s, [date])
    expect(rows.find((r) => r.subject === 'PEDIA')).toMatchObject({ planned: 60, done: 60 })
    expect(rows.find((r) => r.subject === 'PHARMA')).toMatchObject({ planned: 45, done: 0 })
  })
})

describe('makeRoom', () => {
  it('pushes flexible blocks after a new event and reports fixed conflicts', () => {
    const d = dayPlan(plannerState([]), '2027-01-04')
    // A 7–8 pm meeting on Monday lands on the FCH2 review.
    const plan = makeRoom(d.blocks, toMin('19:00'), toMin('20:00'))
    expect(plan.conflicts).toEqual([])
    const moved = Object.fromEntries(plan.shifts.map((x) => [x.ref, x.to && x.to.map(clock).join('-')]))
    expect(moved['mon-rev']).toBe('8 pm-9 pm')
    expect(moved['mon-pre']).toBe('9 pm-10:30 pm')
    // Nothing runs into lights out.
    for (const x of plan.shifts) if (x.to) expect(x.to[1]).toBeLessThanOrEqual(toMin('23:00'))
    const edits = shiftEdits(plan, '2027-01-04')
    expect(edits.find((e) => e.ref === 'mon-rev')).toEqual({ date: '2027-01-04', ref: 'mon-rev', action: 'time', start: '20:00', end: '21:00' })
  })

  it('never moves a class and names it as a conflict', () => {
    const d = dayPlan(plannerState([]), '2027-01-06')
    const plan = makeRoom(d.blocks, toMin('16:00'), toMin('17:00'))
    expect(plan.conflicts.map((b) => b.ref)).toContain('wed-im')
    expect(plan.shifts.some((x) => x.ref === 'wed-im')).toBe(false)
  })
})

describe('nowAndNext', () => {
  it('finds the current and next block', () => {
    const d = dayPlan(plannerState([]), '2027-01-04')
    const { now, next } = nowAndNext(d, toMin('19:30'))
    expect(now?.ref).toBe('mon-rev')
    expect(next?.ref).toBe('mon-pre')
  })
})

void ev

import { dueReminders } from '../../src/planner/engine'
describe('dueReminders', () => {
  const s = plannerState(seq([{ kind: 'calitem', itemId: 'x', itemKind: 'event', date: '2027-01-04', title: 'Group study', start: '20:00', end: '21:00', alert: 30 }]))
  const day = dayPlan(s, '2027-01-04')
  it('fires from the reminder time until 10 minutes after the start, once', () => {
    expect(dueReminders(s, day, toMin('19:29'), false, new Set())).toEqual([])
    expect(dueReminders(s, day, toMin('19:30'), false, new Set()).map((b) => b.ref)).toEqual(['x'])
    expect(dueReminders(s, day, toMin('20:10'), false, new Set())).toEqual([])
    expect(dueReminders(s, day, toMin('19:45'), false, new Set(['2027-01-04|x|1200']))).toEqual([])
  })
  it('includes routine reminders only when turned on', () => {
    expect(dueReminders(s, day, toMin('07:08'), false, new Set())).toEqual([])
    expect(dueReminders(s, day, toMin('07:08'), true, new Set()).map((b) => b.ref)).toEqual(['mon-go'])
  })
})
