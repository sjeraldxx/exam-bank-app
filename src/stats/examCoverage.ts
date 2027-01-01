import type { Question, SubjectCode } from '../domain/types'

/** What an exam covers: whole board subjects and/or bank topics. Empty = the whole bank. */
export interface Coverage { subjects: SubjectCode[]; topics: string[] }

export const hasCoverage = (c?: Coverage): c is Coverage => !!c && (c.subjects.length > 0 || c.topics.length > 0)

export function inCoverage(q: Question, c?: Coverage): boolean {
  if (!hasCoverage(c)) return true
  return c.subjects.includes(q.subject) || c.topics.includes(q.topic)
}

/** The bank narrowed to a coverage; the whole bank if the coverage matches nothing (for example, topics since renamed). */
export function coverageBank(bank: Question[], c?: Coverage): Question[] {
  if (!hasCoverage(c)) return bank
  const out = bank.filter((q) => inCoverage(q, c))
  return out.length ? out : bank
}

const STOP = new Set(['and', 'the', 'with', 'from', 'into', 'their', 'that', 'this', 'including', 'other', 'part', 'parts', 'basic', 'introduction', 'overview', 'general', 'principles'])
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w)).map(stem))
/** Plural and simple endings off, so "nerves" meets "nerve". */
const stem = (w: string) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '')

/**
 * Matches each pasted syllabus line to bank topics. Bullets, numbering and blank lines are dropped; a topic matches
 * when every meaningful word of the topic appears in the line, or the line and topic share at least two such words.
 */
export function matchSyllabus(text: string, topics: string[]): { line: string; matches: string[] }[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•◦▪]+|\(?\d+[.)]|\(?[a-z][.)])\s+/i, '').trim()).filter(Boolean)
  const tw = topics.map((t) => ({ t, w: words(t) }))
  return lines.map((line) => {
    const lw = words(line)
    const matches = tw.filter(({ w }) => {
      if (!w.size) return false
      const shared = [...w].filter((x) => lw.has(x)).length
      return shared === w.size || shared >= 2
    }).map(({ t }) => t)
    return { line, matches }
  })
}
