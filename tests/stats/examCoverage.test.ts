import { describe, expect, it } from 'vitest'
import { coverageBank, inCoverage, matchSyllabus } from '../../src/stats/examCoverage'
import { dayPlan } from '../../src/stats/plan'

const q = (id: string, subject: string, topic: string) => ({ id, subject, topic, media: [], case: '' }) as any

describe('inCoverage', () => {
  it('counts everything when there is no coverage or it is empty', () => {
    expect(inCoverage(q('1', 'ANAT', 'Heart'))).toBe(true)
    expect(inCoverage(q('1', 'ANAT', 'Heart'), { subjects: [], topics: [] })).toBe(true)
  })
  it('matches a ticked subject or a picked topic', () => {
    const c = { subjects: ['PHYSIO' as any], topics: ['Brachial plexus'] }
    expect(inCoverage(q('1', 'PHYSIO', 'Renal'), c)).toBe(true)
    expect(inCoverage(q('2', 'ANAT', 'Brachial plexus'), c)).toBe(true)
    expect(inCoverage(q('3', 'ANAT', 'Heart'), c)).toBe(false)
  })
})

describe('hasCoverage', () => {
  it('treats a malformed coverage as none', () => {
    expect(inCoverage(q('1', 'ANAT', 'Heart'), { topics: ['X'] } as any)).toBe(false)
    expect(inCoverage(q('1', 'ANAT', 'Heart'), {} as any)).toBe(true)
  })
})

describe('coverageBank', () => {
  it('narrows the bank, but falls back to all of it when nothing matches', () => {
    const bank = [q('1', 'ANAT', 'Heart'), q('2', 'PHYSIO', 'Renal')]
    expect(coverageBank(bank, { subjects: [], topics: ['Heart'] }).map((x) => x.id)).toEqual(['1'])
    expect(coverageBank(bank, { subjects: [], topics: ['Gone topic'] }).map((x) => x.id)).toEqual(['1', '2'])
  })
})

describe('matchSyllabus', () => {
  const topics = ['Brachial plexus', 'Upper limb nerves', 'Renal physiology', 'Cardiac cycle']
  it('matches pasted lines with bullets, numbering and blank lines to bank topics', () => {
    const r = matchSyllabus('1. The brachial plexus\n\n• Cardiac cycle and heart sounds\n- Embryology of the face', topics)
    expect(r).toEqual([
      { line: 'The brachial plexus', matches: ['Brachial plexus'] },
      { line: 'Cardiac cycle and heart sounds', matches: ['Cardiac cycle'] },
      { line: 'Embryology of the face', matches: [] },
    ])
  })
  it('does not match on one shared word when the topic has a short distinguishing word', () => {
    const t = ['TCA cycle', 'Cardiac cycle', 'GI physiology', 'Renal']
    expect(matchSyllabus('Cardiac cycle\nRenal physiology', t)).toEqual([
      { line: 'Cardiac cycle', matches: ['Cardiac cycle'] },
      { line: 'Renal physiology', matches: ['Renal'] },
    ])
  })
  it('does not match a topic on generic shared words', () => {
    const t = ['Upper limb nerves', 'Blood supply of the heart', 'Heart']
    expect(matchSyllabus('Lower limb nerves\nArterial blood supply of brain\nHeart failure', t).map((x) => x.matches)).toEqual([[], [], ['Heart']])
  })
  it('ignores short and common words', () => {
    expect(matchSyllabus('Nerves of the upper limb', topics)[0].matches).toEqual(['Upper limb nerves'])
  })
})

describe('dayPlan with coverage', () => {
  it('counts unseen questions only inside the next exam\'s coverage', () => {
    const bank = [q('1', 'ANAT', 'Heart'), q('2', 'ANAT', 'Heart'), q('3', 'PHYSIO', 'Renal')]
    const plan = { kind: 'plan', id: 'p', at: '2027-01-01T00:00:00.000Z', device: 'x', exams: [{ label: 'Comprehensive', date: '2027-03-01', coverage: { subjects: [], topics: ['Heart'] } }] } as any
    expect(dayPlan(bank, [plan], [], '2027-01-01')!.unseen).toBe(2)
  })
})
