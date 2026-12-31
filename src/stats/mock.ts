import { SUBJECT_CODES } from '../domain/config'
import type { Event, MockBlockEvent, MockStartEvent, SubjectCode } from '../domain/types'
import { verdict, type BoardVerdict } from './readiness'

export const MOCK_ITEM_CHOICES = [25, 50, 100] as const
export const MOCK_MINUTES_DEFAULT = 120

export interface MockBoard {
  start: MockStartEvent
  /** Latest block per subject (a subject retaken in the same mock keeps the newest result). */
  blocks: Map<SubjectCode, MockBlockEvent>
  remaining: SubjectCode[]
  complete: boolean
  verdict: BoardVerdict | null
}

/** Minutes allowed for one subject block, scaled from the per-100-items allowance. */
export const blockMinutes = (items: number, minutesPer100: number) => Math.max(1, Math.round((items / 100) * minutesPer100))

export function mockBoards(events: Event[], subjects: SubjectCode[] = SUBJECT_CODES): MockBoard[] {
  const starts = events.filter((e): e is MockStartEvent => e.kind === 'mock').sort((a, b) => (a.at < b.at ? -1 : 1))
  return starts.map((start) => {
    const blocks = new Map<SubjectCode, MockBlockEvent>()
    for (const e of events) {
      if (e.kind !== 'mockblock' || e.mockId !== start.mockId) continue
      const prev = blocks.get(e.subject)
      if (!prev || prev.at <= e.at) blocks.set(e.subject, e)
    }
    const remaining = subjects.filter((s) => !blocks.has(s))
    const complete = remaining.length === 0
    const scores = [...blocks.values()].map((b) => ({ subject: b.subject, score: b.total ? b.correct / b.total : 0 }))
    return { start, blocks, remaining, complete, verdict: complete ? verdict(scores) : null }
  })
}

/** The newest mock that still has subjects left, if any. */
export function openMock(events: Event[], subjects?: SubjectCode[]): MockBoard | null {
  const all = mockBoards(events, subjects)
  const last = all[all.length - 1]
  return last && !last.complete ? last : null
}
