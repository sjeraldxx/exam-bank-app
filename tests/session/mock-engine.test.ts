import { describe, expect, it } from 'vitest'
import { answer, blockRemaining, finish, abandon, pauseBlock, rateConfidence, resumeBlock, startSession, type SessionConfig } from '../../src/session/engine'
import { q, seq } from '../helpers/make'

const cfg = (over: Partial<SessionConfig> = {}): SessionConfig => ({
  questions: [q({ answer: 'A' }), q({ answer: 'A' }), q({ answer: 'A' })], mode: 'exam', fixed: true, secondsPerItem: 60,
  device: 'p', dueIds: new Set(), totalSeconds: 600, mock: { mockId: 'M', subject: 'ANAT' }, ...over,
})

describe('mock block clock', () => {
  it('counts down the whole block and stops while paused', () => {
    const c = cfg()
    let s = startSession(c, seq(1), 0)
    expect(blockRemaining(s, c, 60_000)).toBe(540)
    s = pauseBlock(s, 60_000)
    expect(blockRemaining(s, c, 500_000)).toBe(540)
    s = resumeBlock(s, 500_000)
    expect(blockRemaining(s, c, 530_000)).toBe(510)
    expect(blockRemaining(s, c, 10_000_000)).toBe(0)
  })
  it('has no block clock in ordinary sessions', () => {
    const c = cfg({ totalSeconds: undefined, mock: undefined })
    expect(blockRemaining(startSession(c, seq(1), 0), c, 1e9)).toBe(Infinity)
  })
  it('records a mock block result on finish, with unanswered items counted wrong', () => {
    const c = cfg()
    let s = startSession(c, seq(1), 0)
    s = rateConfidence(answer(s, c, 'A', 1000), 'sure')
    const out = finish(s, c, new Date(120_000).toISOString())
    const block = out.events.find((e) => e.kind === 'mockblock')
    expect(block).toMatchObject({ kind: 'mockblock', mockId: 'M', subject: 'ANAT', total: 3, correct: 1, secondsUsed: 120 })
  })
  it('records nothing for the mock when the block is abandoned', () => {
    const c = cfg()
    const out = abandon(startSession(c, seq(1), 0), c, new Date(1000).toISOString())
    expect(out.events.some((e) => e.kind === 'mockblock')).toBe(false)
  })
})
