import { expect, test } from 'vitest'
import { abandon, answer, canEnd, finish, markConfused, next, rateConfidence, reviewItems, startSession, type SessionConfig } from '../../src/session/engine'
import { q, seq } from '../helpers/make'

const qs = [q({ answer: 'A' }), q({ answer: 'B' }), q({ answer: 'C' })]
const cfg = (over: Partial<SessionConfig> = {}): SessionConfig => ({
  questions: qs, mode: 'tutor', fixed: false, secondsPerItem: 60, device: 'phone', dueIds: new Set([qs[0].id]), ...over,
})
const run = (c: SessionConfig, picks: ('A'|'B'|'C'|null)[], conf: ('sure'|'unsure'|'guessed')[]) => {
  let s = startSession(c, seq(2), 0)
  picks.forEach((p, i) => {
    s = answer(s, c, p, 1000 * (i + 1))
    s = rateConfidence(s, conf[i])
    if (i < picks.length - 1) s = next(s)
  })
  return s
}

test('fixed set cannot end until every item is answered', () => {
  const c = cfg({ fixed: true })
  let s = startSession(c, seq(2), 0)
  expect(canEnd(s, c)).toBe(false)
  s = run(c, ['A', 'B'], ['sure', 'sure'])
  expect(canEnd(s, c)).toBe(false)
  s = run(c, ['A', 'B', 'C'], ['sure', 'sure', 'sure'])
  expect(canEnd(s, c)).toBe(true)
})

test('free session can end any time', () => {
  const c = cfg()
  expect(canEnd(startSession(c, seq(2), 0), c)).toBe(true)
})

test('finish emits one attempt per answered item plus a session event', () => {
  const c = cfg()
  const s = run(c, ['A', 'A'], ['sure', 'unsure'])
  const { state, events } = finish(s, c, '2026-12-12T01:00:00.000Z')
  expect(state.status).toBe('finished')
  const attempts = events.filter((e) => e.kind === 'attempt') as any[]
  expect(attempts).toHaveLength(2)
  expect(attempts[0]).toMatchObject({ qid: qs[0].id, correct: true, confidence: 'sure', wasDue: true, ms: 1000, sessionId: s.id })
  expect(attempts[1]).toMatchObject({ qid: qs[1].id, correct: false, wasDue: false })
  expect(events.find((e) => e.kind === 'session')).toMatchObject({ status: 'finished', fixed: false, size: 3 })
})

test('abandoning a fixed set records answered items and status abandoned', () => {
  const c = cfg({ fixed: true })
  const s = run(c, ['A'], ['sure'])
  const { state, events } = abandon(s, c, '2026-12-12T01:00:00.000Z')
  expect(state.status).toBe('abandoned')
  expect(events.filter((e) => e.kind === 'attempt')).toHaveLength(1)
  expect(events.find((e) => e.kind === 'session')).toMatchObject({ status: 'abandoned', fixed: true })
})

test('review lists misses and correct-but-guessed answers', () => {
  const c = cfg()
  const s = run(c, ['A', 'A', 'C'], ['sure', 'sure', 'guessed'])
  expect(reviewItems(s, c).map((r) => r.question.id)).toEqual([qs[1].id, qs[2].id])
})

test('exam timeout is a wrong answer defaulting to guessed', () => {
  const c = cfg({ mode: 'exam' })
  let s = startSession(c, seq(2), 0)
  s = answer(s, c, null, 60000)
  const { events } = finish(s, c, '2026-12-12T01:00:00.000Z')
  expect(events[0]).toMatchObject({ chosen: null, correct: false, confidence: 'guessed', mode: 'exam' })
})

test('confusion tag is carried on the attempt', () => {
  const c = cfg()
  let s = startSession(c, seq(2), 0)
  s = markConfused(rateConfidence(answer(s, c, 'B', 500), 'sure'), 'Median nerve')
  expect(finish(s, c, '2026-12-12T01:00:00.000Z').events[0]).toMatchObject({ confusedWith: 'Median nerve' })
})

test('flushing records answered questions once; finish adds only the rest', async () => {
  const { flushAttempts } = await import('../../src/session/engine')
  const c = cfg()
  let s = run(c, ['A', 'B'], ['sure', 'sure'])
  const first = flushAttempts(s, c)
  expect(first.events).toHaveLength(2)
  s = first.state
  expect(flushAttempts(s, c).events).toHaveLength(0)
  s = rateConfidence(answer(next(s), c, 'C', 5000), 'sure')
  const done = finish(s, c, '2026-12-12T01:00:00.000Z')
  expect(done.events.filter((e) => e.kind === 'attempt')).toHaveLength(1)
})

test('exam time keeps running across pause', async () => {
  const { remainingSeconds } = await import('../../src/session/engine')
  const c = cfg({ mode: 'exam', secondsPerItem: 60 })
  let s = startSession(c, seq(2), 0)
  expect(remainingSeconds(s, c, 20_000)).toBe(40)
  const resumed = JSON.parse(JSON.stringify(s)) // pause = state saved and restored
  expect(remainingSeconds(resumed, c, 50_000)).toBe(10)
  s = next(answer(s, c, 'A', 30_000), 30_000)
  expect(remainingSeconds(s, c, 45_000)).toBe(45)
})

test('an answer can be changed until confidence locks it', () => {
  const c = cfg()
  let s = startSession(c, seq(2), 0)
  s = answer(s, c, 'B', 1000)
  s = answer(s, c, 'A', 3000)
  expect(s.answers[0]!.chosen).toBe('A')
  expect(s.answers[0]!.ms).toBe(3000)
  s = rateConfidence(s, 'sure')
  s = answer(s, c, 'C', 5000)
  expect(s.answers[0]!.chosen).toBe('A')
})

test('time running out on a picked answer keeps the pick', () => {
  const c = cfg({ mode: 'exam' })
  let s = startSession(c, seq(2), 0)
  s = answer(s, c, 'B', 1000)
  s = answer(s, c, null, 60000)
  expect(s.answers[0]!.chosen).toBe('B')
})
