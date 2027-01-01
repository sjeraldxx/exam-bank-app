import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs'
import type { Event } from '../domain/types'
import type { CardState } from '../srs/scheduler'
import { itemKey, type Lesson } from './types'

// Same settings as the question scheduler, in a map of its own.
const scheduler = fsrs({ enable_fuzz: false, enable_short_term: false })
const GRADE: Record<'again' | 'hard' | 'good', Grade> = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good }
const byTime = (a: Event, b: Event) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1)

/** The spaced-repetition state of every recall item you have graded. */
export function recallSchedule(events: Event[]): Map<string, CardState> {
  const cards = new Map<string, Card>()
  const out = new Map<string, CardState>()
  for (const e of [...events].sort(byTime)) {
    if (e.kind !== 'recall') continue
    const at = new Date(e.at)
    const next = scheduler.next(cards.get(e.itemId) ?? createEmptyCard<Card>(at), at, GRADE[e.rating]).card
    cards.set(e.itemId, next)
    out.set(e.itemId, { due: next.due, reps: next.reps, lapses: next.lapses, lastAt: at })
  }
  return out
}

/** Recall items due now, from finished lessons that are still in the course, oldest due first. */
export function dueRecall(schedule: Map<string, CardState>, now: Date, lessons: Lesson[], done: Set<string>): string[] {
  const live = lessons.filter((l) => done.has(l.id)).flatMap((l) => l.items.map((i) => itemKey(l.id, i.id)))
  const liveSet = new Set(live)
  const graded = [...schedule].filter(([k, s]) => liveSet.has(k) && s.due <= now).sort((x, y) => x[1].due.getTime() - y[1].due.getTime()).map(([k]) => k)
  // Items of finished lessons you never graded (stopped early, or added later) are due too, after the graded ones.
  return [...graded, ...live.filter((k) => !schedule.has(k))]
}

/** The last step seen in each lesson, and the lessons finished. */
export function lessonProgress(events: Event[]): { step: Map<string, number>; done: Set<string> } {
  const step = new Map<string, number>()
  const done = new Set<string>()
  for (const e of [...events].sort(byTime)) {
    if (e.kind === 'lessonstep') step.set(e.lessonId, e.step)
    else if (e.kind === 'lessondone') done.add(e.lessonId)
  }
  return { step, done }
}

export const courseOrder = (a: Lesson, b: Lesson) => a.unitOrder - b.unitOrder || a.order - b.order || a.id.localeCompare(b.id)

/** The first lesson in course order you haven't finished. */
export function nextLesson(lessons: Lesson[], done: Set<string>): Lesson | null {
  return [...lessons].sort(courseOrder).find((l) => !done.has(l.id)) ?? null
}
