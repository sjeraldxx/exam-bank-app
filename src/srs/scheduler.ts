import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs'
import type { Confidence, Event } from '../domain/types'

export interface CardState { due: Date; reps: number; lapses: number; lastAt?: Date }

// Short-term (minute) steps are off: a miss comes back the next day; "Retry missed now" covers same-session repetition.
const scheduler = fsrs({ enable_fuzz: false, enable_short_term: false })

export function toRating(correct: boolean, c: Confidence): Grade {
  if (!correct || c === 'guessed') return Rating.Again
  return c === 'unsure' ? Rating.Hard : Rating.Good
}

export function buildSchedule(events: Event[]): Map<string, CardState> {
  const attempts = events
    .filter((e) => e.kind === 'attempt')
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))
  const cards = new Map<string, Card>()
  const out = new Map<string, CardState>()
  for (const e of attempts) {
    if (e.kind !== 'attempt') continue
    const at = new Date(e.at)
    const card: Card = cards.get(e.qid) ?? createEmptyCard<Card>(at)
    const next = scheduler.next(card, at, toRating(e.correct, e.confidence)).card
    cards.set(e.qid, next)
    out.set(e.qid, { due: next.due, reps: next.reps, lapses: next.lapses, lastAt: at })
  }
  return out
}

export function dueIds(schedule: Map<string, CardState>, now: Date): string[] {
  return [...schedule.entries()]
    .filter(([, s]) => s.due.getTime() <= now.getTime())
    .sort((a, b) => a[1].due.getTime() - b[1].due.getTime())
    .map(([id]) => id)
}
