import { localDate } from '../domain/config'
import type { Event } from '../domain/types'

export type TodayKind = 'reviews' | 'recall' | 'new' | 'lesson'
export interface TodayLine { kind: TodayKind; target: number; minutes: number; lessonId?: string; title?: string }
export interface TodayCounts { reviews: number; recall: number; new: number; lessonsDone: string[] }

export const TODAY_MINUTES = [20, 45, 90] as const
export type TodayMinutes = (typeof TODAY_MINUTES)[number]
const PER = { reviews: 1, recall: 0.5, new: 1 }

/** Turns the time the student has into checklist lines: due reviews, course recall, new questions, then a lesson if it fits. */
export function buildToday(input: { minutes: TodayMinutes; due: number; recallDue: number; newLeft: number; lesson?: { id: string; title: string; minutes: number } }): TodayLine[] {
  let left = input.minutes
  const out: TodayLine[] = []
  for (const [kind, have] of [['reviews', input.due], ['recall', input.recallDue], ['new', input.newLeft]] as const) {
    const target = Math.min(have, Math.floor(left / PER[kind]))
    if (target <= 0) continue
    const minutes = Math.ceil(target * PER[kind])
    out.push({ kind, target, minutes })
    left -= minutes
  }
  if (input.lesson && input.lesson.minutes <= left) out.push({ kind: 'lesson', target: 1, minutes: input.lesson.minutes, lessonId: input.lesson.id, title: input.lesson.title })
  return out
}

/** What was done today: due reviews answered, course recall cards graded, questions seen for the first time, lessons finished. */
export function todayCounts(events: Event[], today: string): TodayCounts {
  const c: TodayCounts = { reviews: 0, recall: 0, new: 0, lessonsDone: [] }
  const first = new Map<string, string>()
  for (const e of events) {
    const d = localDate(new Date(e.at))
    if (e.kind === 'attempt') {
      if (!first.has(e.qid) || first.get(e.qid)! > d) first.set(e.qid, d)
      if (d === today && e.wasDue) c.reviews++
    } else if (d !== today) continue
    else if (e.kind === 'recall' && !e.itemId.startsWith('rx/')) c.recall++
    else if (e.kind === 'lessondone' && !c.lessonsDone.includes(e.lessonId)) c.lessonsDone.push(e.lessonId)
  }
  for (const d of first.values()) if (d === today) c.new++
  return c
}

/** A line is done when what was done since the list was made reaches its target. */
export function lineDone(line: TodayLine, base: TodayCounts, now: TodayCounts): boolean {
  if (line.kind === 'lesson') return !!line.lessonId && now.lessonsDone.includes(line.lessonId)
  return now[line.kind] - base[line.kind] >= line.target
}
