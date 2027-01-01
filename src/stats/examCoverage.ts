import type { Event, ExamDate, Question, SubjectCode } from '../domain/types'
import { examDates, nextExam } from './plan'

/** What an exam covers: whole board subjects and/or bank topics. Empty = the whole bank. */
export interface Coverage { subjects: SubjectCode[]; topics: string[] }

export const hasCoverage = (c?: Coverage): c is Coverage => !!c && ((c.subjects?.length ?? 0) > 0 || (c.topics?.length ?? 0) > 0)

export function inCoverage(q: Question, c?: Coverage): boolean {
  if (!hasCoverage(c)) return true
  return !!c.subjects?.includes(q.subject) || !!c.topics?.includes(q.topic)
}

/** The bank narrowed to a coverage; the whole bank if the coverage matches nothing (for example, topics since renamed). */
export function coverageBank(bank: Question[], c?: Coverage): Question[] {
  if (!hasCoverage(c)) return bank
  const out = bank.filter((q) => inCoverage(q, c))
  return out.length ? out : bank
}

const STOP = new Set(['of', 'in', 'on', 'to', 'an', 'at', 'by', 'as', 'or', 'is', 'its', 'for', 'and', 'the', 'with', 'from', 'into', 'their', 'that', 'this', 'including', 'other', 'part', 'parts', 'basic', 'introduction', 'overview', 'general', 'principles'])
const words = (s: string) => new Set(s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w)).map(stem))
/** Plural and simple endings off, so "nerves" meets "nerve". */
const stem = (w: string) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '')

/**
 * Matches each pasted syllabus line to bank topics. Bullets, numbering and blank lines are dropped; a topic matches
 * when every meaningful word of the topic appears in the line, or at least two and three quarters of them do.
 */
export function matchSyllabus(text: string, topics: string[]): { line: string; matches: string[] }[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•◦▪]+|\(?\d+[.)]|\(?[a-z][.)])\s+/i, '').trim()).filter(Boolean)
  const tw = topics.map((t) => ({ t, w: words(t) }))
  return lines.map((line) => {
    const lw = words(line)
    const matches = tw.filter(({ w }) => {
      if (!w.size) return false
      const shared = [...w].filter((x) => lw.has(x)).length
      // Every word of the topic, or most of a longer one; two generic shared words alone ("limb nerves") are not enough.
      return shared === w.size || (shared >= 2 && shared / w.size >= 0.75)
    }).map(({ t }) => t)
    return { line, matches }
  })
}

/** The next exam that has a coverage set, if the next exam has one. */
export function nextCoverage(events: Event[], today: string): (ExamDate & { daysLeft: number; coverage: Coverage }) | null {
  const e = nextExam(examDates(events), today)
  return e && hasCoverage(e.coverage) ? (e as ExamDate & { daysLeft: number; coverage: Coverage }) : null
}

/** How far into a coverage: questions in it, how many seen, and accuracy over the last 90 days. */
export function coverageProgress(bank: Question[], events: Event[], c: Coverage, now: Date): { total: number; seen: number; answered: number; correct: number } {
  const ids = new Set(bank.filter((q) => inCoverage(q, c)).map((q) => q.id))
  const seen = new Set<string>()
  let answered = 0, correct = 0
  const from = now.getTime() - 90 * 86400000
  for (const e of events) if (e.kind === 'attempt' && ids.has(e.qid)) {
    seen.add(e.qid)
    if (Date.parse(e.at) >= from) { answered++; if (e.correct) correct++ }
  }
  return { total: ids.size, seen: seen.size, answered, correct }
}
