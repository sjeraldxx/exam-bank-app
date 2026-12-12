import { describe, expect, it } from 'vitest'
import { CHEER_VARIANTS, goalCheer, sessionCheer, startCheer } from '../../src/personal/cheers'

describe('sessionCheer', () => {
  it('bands by score', () => {
    expect(sessionCheer(18, 20).tone).toBe('celebrate')
    expect(sessionCheer(17, 20).tone).toBe('celebrate')
    expect(sessionCheer(14, 20).tone).toBe('steady')
    expect(sessionCheer(12, 20).tone).toBe('steady')
    expect(sessionCheer(10, 20).tone).toBe('encourage')
  })
  it('handles an empty session', () => expect(() => sessionCheer(0, 0)).not.toThrow())
  it('is never negative', () => {
    const all: string[] = []
    for (let seed = 0; seed <= 20; seed++) for (const [c, t] of [[20, 20], [13, 20], [2, 20], [0, 0]]) {
      const ch = sessionCheer(c, t, 'Ana', seed); all.push(ch.title, ch.body)
    }
    for (const v of Object.values(CHEER_VARIANTS).flat()) all.push(v.title, v.body)
    for (const s of all) expect(s).not.toMatch(/fail|bad|lazy|disappoint|shame/i)
  })
  it('uses the name when given', () => {
    const texts = Array.from({ length: 10 }, (_, s) => { const c = sessionCheer(20, 20, 'Ana', s); return c.title + c.body })
    expect(texts.some((t) => t.includes('Ana'))).toBe(true)
    expect(texts.every((t) => !t.includes('{name}'))).toBe(true)
  })
})

describe('startCheer', () => {
  it('welcomes back after 2+ days away', () =>
    expect(startCheer({ today: '2026-12-12', lastActiveDay: '2026-12-09', streak: 1, firstToday: true })?.tone).toBe('welcome'))
  it('marks streak milestones', () =>
    expect(startCheer({ today: '2026-12-12', lastActiveDay: '2026-12-11', streak: 7, firstToday: true })?.tone).toBe('milestone'))
  it('stays quiet after the first session of the day', () =>
    expect(startCheer({ today: '2026-12-12', lastActiveDay: '2026-12-11', streak: 7, firstToday: false })).toBeNull())
})

describe('goalCheer', () => {
  it('celebrates', () => expect(goalCheer('Ana').tone).toBe('celebrate'))
})

import { personalBest } from '../../src/personal/cheers'
import { att } from '../helpers/make'
describe('personalBest', () => {
  const on = (d: number, i: number) => new Date(2026, 11, d, 9, i).toISOString()
  const day = (d: number, n: number) => Array.from({ length: n }, (_, i) => att('q' + i, on(d, i), true))
  it('cheers a new daily record', () => expect(personalBest([...day(10, 5), ...day(12, 8)], '2026-12-12')?.title).toMatch(/record|best/i))
  it('stays quiet when today is not a record', () => expect(personalBest([...day(10, 9), ...day(12, 8)], '2026-12-12')).toBeNull())
  it('needs earlier history to call it a record', () => expect(personalBest(day(12, 8), '2026-12-12')).toBeNull())
})
