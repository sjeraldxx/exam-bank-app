import { describe, expect, it } from 'vitest'
import type { Event, MockBlockEvent, MockStartEvent, PlanEvent, SubjectCode } from '../../src/domain/types'
import { projection, readiness, verdict } from '../../src/stats/readiness'
import { blockMinutes, mockBoards, openMock } from '../../src/stats/mock'
import { dayPlan, examDates, nextExam, pickNew } from '../../src/stats/plan'
import { calibration, overconfident, reasonSummary } from '../../src/stats/calibration'
import { checkedMonth, isLawQuestion, lawReport, lawStatus, recheckPrompt } from '../../src/stats/laws'
import { explainPrompt, moreLikePrompt } from '../../src/claude/prompts'
import { firstSentence, recallText, recentMisses } from '../../src/review/recall'
import { scriptFor, speakable } from '../../src/audio/script'
import { att, q, seq } from '../helpers/make'

const NOW = new Date(2026, 11, 31, 12, 0)
const iso = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString()

describe('PLE pass rule', () => {
  it('passes at 75% average with no subject under 50%', () => {
    expect(verdict([{ subject: 'ANAT', score: 0.75 }, { subject: 'PATH', score: 0.75 }]).passes).toBe(true)
  })
  it('fails when one subject is under 50% even if the average is high', () => {
    const v = verdict([{ subject: 'ANAT', score: 0.99 }, { subject: 'PATH', score: 0.49 }, { subject: 'IM', score: 0.99 }])
    expect(v.average).toBeGreaterThan(0.75)
    expect(v.belowFloor).toEqual(['PATH'])
    expect(v.passes).toBe(false)
  })
  it('fails under a 75% average', () => {
    expect(verdict([{ subject: 'ANAT', score: 0.74 }]).passes).toBe(false)
  })
})

describe('readiness estimates', () => {
  it('starts at 50% with no data and moves toward the observed accuracy', () => {
    const a = q({ subject: 'ANAT' }), b = q({ subject: 'PATH' })
    const none = readiness([a, b], [], NOW)
    expect(none.map((r) => r.estimate)).toEqual([0.5, 0.5])
    expect(none[0].state).toBe('no_data')
    const evs = Array.from({ length: 30 }, (_, i) => att(a.id, iso(20 + (i % 5)), true))
    const r = readiness([a, b], evs, NOW).find((x) => x.subject === 'ANAT')!
    expect(r.estimate).toBeCloseTo((30 + 5) / 40)
    expect(r.coverage).toBe(1)
    expect(r.state).toBe('strong')
  })
  it('ignores answers older than 90 days but still counts them for coverage', () => {
    const a = q({ subject: 'ANAT' })
    const old = att(a.id, new Date(2026, 5, 1).toISOString(), false)
    const r = readiness([a], [old], NOW)[0]
    expect(r.evidence).toBe(0)
    expect(r.answered).toBe(1)
  })
  it('does not flag a subject from a handful of answers', () => {
    const a = q({ subject: 'PATH' })
    const r = readiness([a], [att(a.id, iso(30), false)], NOW)[0]
    expect(r.estimate).toBeLessThan(0.5)
    expect(r.state).toBe('early')
  })
  it('weights mock blocks double', () => {
    const a = q({ subject: 'ANAT' })
    const mb: MockBlockEvent = { kind: 'mockblock', id: 'm', at: iso(30), device: 'p', mockId: 'x', sessionId: 's', subject: 'ANAT', total: 10, correct: 2, secondsUsed: 1 }
    const r = readiness([a], [mb], NOW)[0]
    expect(r.evidence).toBe(20)
    expect(r.estimate).toBeCloseTo((4 + 5) / 30)
    expect(r.state).toBe('below_floor')
  })
  it('projects a board result only when every subject has data', () => {
    const a = q({ subject: 'ANAT' }), b = q({ subject: 'PATH' })
    expect(projection(readiness([a, b], [att(a.id, iso(30), true)], NOW))).toBeNull()
    const p = projection(readiness([a, b], [att(a.id, iso(30), true), att(b.id, iso(30), true)], NOW))!
    expect(p.average).toBeCloseTo(6 / 11)
  })
})

describe('mock boards', () => {
  const start: MockStartEvent = { kind: 'mock', id: 'st', at: iso(1), device: 'p', mockId: 'M1', itemsPerSubject: 50, minutesPer100: 120 }
  const block = (subject: SubjectCode, correct: number, at = iso(2)): MockBlockEvent =>
    ({ kind: 'mockblock', id: `b-${subject}-${at}`, at, device: 'p', mockId: 'M1', sessionId: 's', subject, total: 50, correct, secondsUsed: 100 })
  it('scales the time to the block size', () => {
    expect(blockMinutes(100, 120)).toBe(120)
    expect(blockMinutes(25, 120)).toBe(30)
  })
  it('tracks remaining subjects and scores a completed mock with the PLE rule', () => {
    const subjects: SubjectCode[] = ['ANAT', 'PATH']
    expect(openMock([start, block('ANAT', 40)], subjects)!.remaining).toEqual(['PATH'])
    const done = mockBoards([start, block('ANAT', 45), block('PATH', 24)], subjects)[0]
    expect(done.complete).toBe(true)
    expect(done.verdict!.belowFloor).toEqual(['PATH'])
    expect(done.verdict!.passes).toBe(false)
    expect(openMock([start, block('ANAT', 45), block('PATH', 24)], subjects)).toBeNull()
  })
  it('keeps the newest result when a subject is retaken', () => {
    const b = mockBoards([start, block('ANAT', 10, iso(2)), block('ANAT', 40, iso(3))], ['ANAT'])[0]
    expect(b.blocks.get('ANAT')!.correct).toBe(40)
  })
})

describe('study plan', () => {
  const plan = (exams: PlanEvent['exams'], at = iso(1)): PlanEvent => ({ kind: 'plan', id: `p${at}`, at, device: 'p', exams })
  it('uses the latest plan and picks the nearest future exam', () => {
    const evs = [plan([{ label: 'Old', date: '2027-01-01' }], iso(1)), plan([{ label: 'PLE', date: '2028-03-10' }, { label: 'Comprehensive', date: '2027-05-20' }], iso(2))]
    expect(examDates(evs).map((e) => e.label)).toEqual(['Comprehensive', 'PLE'])
    expect(nextExam(examDates(evs), '2026-12-31')!.label).toBe('Comprehensive')
    expect(nextExam(examDates(evs), '2027-06-01')!.label).toBe('PLE')
  })
  it('spreads unseen questions over the days before the two-week review window', () => {
    const bank = Array.from({ length: 300 }, () => q())
    const p = dayPlan(bank, [plan([{ label: 'Comp', date: '2027-01-30' }])], [], '2026-12-31')!
    expect(p.exam.daysLeft).toBe(30)
    expect(p.phase).toBe('learn')
    expect(p.newTarget).toBe(Math.ceil(300 / 16))
  })
  it('stops new questions in the last two weeks', () => {
    const bank = Array.from({ length: 30 }, () => q())
    const p = dayPlan(bank, [plan([{ label: 'Comp', date: '2027-01-10' }])], ['x'], '2026-12-31')!
    expect(p.phase).toBe('review')
    expect(p.newTarget).toBe(0)
    expect(p.due).toBe(1)
  })
  it('counts new questions done today', () => {
    const bank = Array.from({ length: 40 }, () => q())
    const evs: Event[] = [plan([{ label: 'Comp', date: '2027-06-30' }]), att(bank[0].id, iso(31, 9), true), att(bank[1].id, iso(30), true), att(bank[1].id, iso(31, 9), true)]
    const p = dayPlan(bank, evs, [], '2026-12-31')!
    expect(p.newDone).toBe(1)
    expect(p.unseen).toBe(38)
  })
  it('gives weaker subjects more of the new questions', () => {
    const bank = [...Array.from({ length: 50 }, () => q({ subject: 'ANAT' })), ...Array.from({ length: 50 }, () => q({ subject: 'PATH' }))]
    const r = [
      { subject: 'ANAT' as const, estimate: 0.9, evidence: 50, coverage: 0.9, answered: 45, total: 50, state: 'strong' as const },
      { subject: 'PATH' as const, estimate: 0.4, evidence: 50, coverage: 0.1, answered: 5, total: 50, state: 'below_floor' as const },
    ]
    const picked = pickNew(bank, [], r, 20, seq(3))
    expect(picked).toHaveLength(20)
    expect(picked.filter((x) => x.subject === 'PATH').length).toBeGreaterThan(14)
    expect(new Set(picked.map((x) => x.id)).size).toBe(20)
  })
})

describe('confidence and miss reasons', () => {
  it('reports accuracy per confidence level', () => {
    const a = q()
    const rows = calibration([att(a.id, iso(30), true, 'sure'), att(a.id, iso(30), false, 'sure'), att(a.id, iso(30), true, 'guessed')], NOW)
    expect(rows[0]).toEqual({ confidence: 'sure', total: 2, correct: 1 })
    expect(rows[2]).toEqual({ confidence: 'guessed', total: 1, correct: 1 })
  })
  it('lists sure-but-wrong questions until answered correctly', () => {
    const a = q(), b = q()
    const evs = [att(a.id, iso(28), false, 'sure'), att(b.id, iso(28), false, 'sure'), att(b.id, iso(29), true, 'unsure')]
    expect(overconfident(evs, [a, b])).toEqual([a.id])
  })
  it('summarizes tags with the latest tag winning', () => {
    const evs: Event[] = [
      { kind: 'misstag', id: '1', at: iso(30, 9), device: 'p', sessionId: 's', qid: 'Q', reason: 'gap' },
      { kind: 'misstag', id: '2', at: iso(30, 10), device: 'p', sessionId: 's', qid: 'Q', reason: 'misread' },
      { kind: 'misstag', id: '3', at: iso(30, 10), device: 'p', sessionId: 's', qid: 'R', reason: 'misread' },
    ]
    const s = reasonSummary(evs, NOW)
    expect(s.counts).toEqual({ gap: 0, misread: 2, changed: 0, time: 0 })
    expect(s.top).toBe('misread')
  })
})

describe('law check dates', () => {
  it('finds law questions and reads the checked month', () => {
    const a = q({ stem: 'Under RA 11229, where must a 10-year-old sit?', source: 'RA 11229; checked Dec 2026' })
    const b = q({ stem: 'Which nerve supplies the deltoid?' })
    const c = q({ stem: 'Under the Milk Code (EO 51), what is banned?', source: 'EO 51' })
    expect(isLawQuestion(a)).toBe(true)
    expect(isLawQuestion(b)).toBe(false)
    expect(checkedMonth(a)).toBe('2026-12')
    expect(lawStatus(a, '2027-05-31')).toBe('fresh')
    expect(lawStatus(a, '2027-06-01')).toBe('stale')
    expect(lawStatus(c, '2026-12-31')).toBe('undated')
    const r = lawReport([a, b, c], '2026-12-31')
    expect([r.total, r.fresh.length, r.undated.length]).toEqual([2, 1, 1])
    expect(recheckPrompt([c])).toContain(`[${c.id}]`)
  })
})

describe('Claude prompts', () => {
  it('explains against the chosen option and asks for importable rows', () => {
    const a = q({ stem: 'What is X?', options: { A: 'Right', B: 'Wrong', C: 'c', D: 'd' }, answer: 'A' })
    const e = explainPrompt(a, 'B')
    expect(e).toContain('I chose B. Wrong.')
    expect(e).toContain('Keyed answer: A. Right')
    const m = moreLikePrompt(a)
    expect(m).toContain('id,subject,course,topic,bloom,stem')
    expect(m).toContain('Write 3 new')
  })
})

describe('recall sheet', () => {
  it('collects wrong and guessed answers in the date range, most missed first', () => {
    const a = q({ topic: 'Heart', hook: 'Hook A' }), b = q({ topic: 'Lung', explanation: 'First. Second.' })
    const evs = [att(a.id, iso(30), false), att(a.id, iso(31), false), att(b.id, iso(31), true, 'guessed'), att(b.id, iso(20), false)]
    const items = recentMisses([a, b], evs, '2026-12-25', '2026-12-31')
    expect(items.map((i) => [i.q.id, i.times])).toEqual([[a.id, 2], [b.id, 1]])
    expect(firstSentence('First. Second.')).toBe('First.')
    const t = recallText(items, 'Sheet')
    expect(t).toContain('HEART\n• Hook A')
    expect(t).toContain('• First.')
  })
})

describe('audio script', () => {
  it('reads question, options, a thinking pause, then the answer', () => {
    const a = q({ topic: 'T', stem: 'S vs X?', hook: 'H', answer: 'B' })
    const s = scriptFor(a, 'questions', 4000)
    expect(s.map((u) => u.kind)).toEqual(['topic', 'stem', 'option', 'option', 'option', 'option', 'answer', 'hook'])
    expect(s[1].text).toBe('S versus X?')
    expect(s[5].pauseAfterMs).toBe(4000)
    expect(scriptFor(a, 'hooks').map((u) => u.text)).toEqual(['T', 'H'])
    expect(speakable('A → B')).toBe('A leads to B')
  })
})
