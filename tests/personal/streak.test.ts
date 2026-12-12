import { describe, expect, it } from 'vitest'
import { lastActiveDay, streak } from '../../src/personal/streak'
import { att } from '../helpers/make'

const on = (d: number, h = 9) => new Date(2026, 11, d, h).toISOString()

describe('streak', () => {
  it('counts consecutive days', () => expect(streak([att('a', on(10), true), att('a', on(11), true), att('a', on(12), true)], '2026-12-12')).toBe(3))
  it('breaks on a gap', () => expect(streak([att('a', on(10), true), att('a', on(12), true)], '2026-12-12')).toBe(1))
  it('stays alive until today ends', () => expect(streak([att('a', on(10), true), att('a', on(11), true)], '2026-12-12')).toBe(2))
  it('is zero with no recent study', () => expect(streak([att('a', on(5), true)], '2026-12-12')).toBe(0))
  it('finds the last active day before today', () =>
    expect(lastActiveDay([att('a', on(8), true), att('a', on(10), true), att('a', on(12), true)], '2026-12-12')).toBe('2026-12-10'))
})
