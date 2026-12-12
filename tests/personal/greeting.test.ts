import { describe, expect, it } from 'vitest'
import { displayName, greeting, slotOf } from '../../src/personal/greeting'
import { pickQuote, QUOTES } from '../../src/personal/quotes'

const at = (h: number, m = 0, day = 12) => new Date(2026, 11, day, h, m)

describe('slotOf', () => {
  it.each([[4, 59, 'late'], [5, 0, 'morning'], [11, 59, 'morning'], [12, 0, 'afternoon'], [17, 59, 'afternoon'], [18, 0, 'evening'], [21, 59, 'evening'], [22, 0, 'late'], [0, 30, 'late']] as const)(
    '%i:%i is %s', (h, m, slot) => expect(slotOf(at(h, m))).toBe(slot))
})

describe('greeting', () => {
  it('uses the name and the time of day', () => {
    const g = greeting('Ana', at(9))
    expect(g).toContain('Ana')
    expect(g).toMatch(/morning|buntag/i)
  })
  it('reads cleanly without a name', () => {
    for (const h of [6, 13, 19, 23]) {
      const g = greeting(undefined, at(h))
      expect(g).not.toMatch(/,\s*[!.]?$|, ,|,!/)
      expect(g.length).toBeGreaterThan(3)
    }
  })
  it('is stable within a slot', () => expect(greeting('Ana', at(9))).toBe(greeting('Ana', at(10, 45))))
})

describe('displayName', () => {
  it('treats blank as no name', () => expect(displayName('   ')).toBeUndefined())
  it('trims', () => expect(displayName('  Ana ')).toBe('Ana'))
  it('cuts long names', () => {
    const d = displayName('A'.repeat(40))!
    expect(d.length).toBe(30)
    expect(d.endsWith('…')).toBe(true)
  })
  it('keeps emoji', () => expect(displayName('Rey 🩺')).toBe('Rey 🩺'))
})

describe('quotes', () => {
  it('has at least 80 short quotes', () => {
    expect(QUOTES.length).toBeGreaterThanOrEqual(80)
    for (const q of QUOTES) expect(q.text.length, q.text).toBeLessThanOrEqual(160)
  })
  it('is stable within a slot', () => expect(pickQuote(at(9))).toBe(pickQuote(at(10, 30))))
  it('varies across the day', () => {
    const picks = new Set([6, 13, 19, 23].map((h) => pickQuote(at(h)).text))
    expect(picks.size).toBeGreaterThanOrEqual(2)
  })
  it('draws rest lines late at night', () => expect(pickQuote(at(23)).tags).toContain('late'))
  it('gives another on tap', () => expect(pickQuote(at(9), 1)).not.toBe(pickQuote(at(9), 0)))
})
