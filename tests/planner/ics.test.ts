import { describe, expect, it } from 'vitest'
import { plannerState } from '../../src/planner/engine'
import { plannerIcs } from '../../src/planner/ics'

const lines = (s: string) => s.split('\r\n')

describe('plannerIcs', () => {
  const s = plannerState([])
  const out = plannerIcs(s, '2027-01-04', 7, '20270102T000000Z')

  it('is a calendar with CRLF line endings', () => {
    expect(out.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(out.trimEnd().endsWith('END:VCALENDAR')).toBe(true)
    expect(out).toContain('VERSION:2.0')
  })

  it('leaves out sleep and free time', () => {
    expect(out).not.toMatch(/CATEGORIES:(Sleep|Free time)/)
  })

  it('uses floating local times and stable ids', () => {
    const ev = out.split('BEGIN:VEVENT')[1]
    expect(ev).toMatch(/DTSTART:20270104T\d{6}\r\n/)
    expect(ev).toMatch(/UID:20270104-[^@]+@exam-bank\r\n/)
    expect(plannerIcs(s, '2027-01-04', 7, '20270102T000000Z')).toBe(out)
  })

  it('adds an alarm for blocks with a reminder', () => {
    const withAlert = out.split('BEGIN:VEVENT').slice(1).filter((e) => e.includes('BEGIN:VALARM'))
    expect(withAlert.length).toBeGreaterThan(0)
    expect(withAlert[0]).toMatch(/TRIGGER:-PT\d+M/)
  })

  it('carries blocks past midnight into the next day', () => {
    const evs = out.split('BEGIN:VEVENT').slice(1)
    for (const e of evs) {
      const st = e.match(/DTSTART:(\d{8}T\d{6})/)![1]
      const en = e.match(/DTEND:(\d{8}T\d{6})/)![1]
      expect(en > st).toBe(true)
    }
  })

  it('escapes commas and semicolons in titles', () => {
    const t = plannerState([{ id: 'x', at: '2027-01-01T00:00:00Z', device: 'd', kind: 'calitem', itemId: 'i1', itemKind: 'event', title: 'Pick up, then; go', date: '2027-01-05', start: '15:00', end: '16:00' } as never])
    expect(plannerIcs(t, '2027-01-05', 1, 'X')).toContain('SUMMARY:Pick up\\, then\\; go')
  })

  it('folds long lines at 75 octets', () => {
    for (const l of lines(out)) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
})
