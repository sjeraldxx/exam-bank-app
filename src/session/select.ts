import { BLOOM_LOWER } from '../domain/config'
import { LETTERS, type Letter, type Question, type SubjectCode } from '../domain/types'
import type { CardState } from '../srs/scheduler'
import { inCoverage, type Coverage } from '../stats/examCoverage'

export type Scope =
  | { kind: 'due' } | { kind: 'coverage'; coverage: Coverage } | { kind: 'weak' } | { kind: 'random' } | { kind: 'unverified' } | { kind: 'overconfident' }
  | { kind: 'filter'; subjects?: SubjectCode[]; courses?: string[]; topics?: string[]; bloom?: 'lower' | 'higher'; qtypes?: ('image' | 'case')[] }

export interface SelectCtx {
  schedule: Map<string, CardState>
  weakTopics: Set<string>
  /** Questions last answered wrong while sure. */
  overconfident?: Set<string>
  now: Date
  rand: () => number
  /** Whether an image is available on this device; questions with missing images are skipped. */
  hasMedia?: (path: string) => boolean
  /** Images of a case's opening text (cases/*.csv). */
  caseMedia?: (caseId: string) => string[]
}

export function shuffled<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function inScope(q: Question, scope: Scope, ctx: SelectCtx): boolean {
  switch (scope.kind) {
    case 'due': {
      const s = ctx.schedule.get(q.id)
      return !!s && s.due.getTime() <= ctx.now.getTime()
    }
    case 'coverage': return inCoverage(q, scope.coverage)
    case 'weak': return ctx.weakTopics.has(q.topic)
    case 'unverified': return !q.verified
    case 'overconfident': return !!ctx.overconfident?.has(q.id)
    case 'random': return true
    case 'filter': {
      if (scope.subjects?.length && !scope.subjects.includes(q.subject)) return false
      if (scope.courses?.length && !scope.courses.includes(q.course)) return false
      if (scope.topics?.length && !scope.topics.includes(q.topic)) return false
      if (scope.bloom === 'lower' && !BLOOM_LOWER.includes(q.bloom)) return false
      if (scope.bloom === 'higher' && BLOOM_LOWER.includes(q.bloom)) return false
      if (scope.qtypes?.length) {
        const isImage = q.type === 'image_mcq' || q.media.length > 0
        const ok = (scope.qtypes.includes('image') && isImage) || (scope.qtypes.includes('case') && !!q.case)
        if (!ok) return false
      }
      return true
    }
  }
}

export function selectQuestions(bank: Question[], scope: Scope, count: number, ctx: SelectCtx): Question[] {
  const has = (m: string) => !ctx.hasMedia || ctx.hasMedia(m)
  // A case set is one unit: all its questions in file row order; a missing image anywhere skips the whole case.
  const units: Question[][] = []
  const caseUnits = new Map<string, Question[]>()
  for (const q of bank) {
    if (!q.case) {
      if (q.media.every(has)) units.push([q])
    }
    else if (caseUnits.has(q.case)) caseUnits.get(q.case)!.push(q)
    else {
      const u = [q]
      caseUnits.set(q.case, u)
      units.push(u)
    }
  }
  for (const [id, u] of caseUnits) {
    u.sort((a, b) => a.file.localeCompare(b.file) || a.row - b.row)
    const ok = u.every((q) => q.media.every(has)) && (ctx.caseMedia?.(id) ?? []).every(has)
    if (!ok) units.splice(units.indexOf(u), 1)
  }
  const picked = units.filter((u) => u.some((q) => inScope(q, scope, ctx)))
  const now = ctx.now.getTime()
  const due = (q: Question) => ctx.schedule.get(q.id)?.due.getTime()
  const overdue: { u: Question[]; at: number }[] = []
  const unseen: Question[][] = []
  const rest: Question[][] = []
  for (const u of picked) {
    const dues = u.map(due).filter((d): d is number => d !== undefined)
    const over = dues.filter((d) => d <= now)
    if (over.length) overdue.push({ u, at: Math.min(...over) })
    else if (dues.length < u.length) unseen.push(u)
    else rest.push(u)
  }
  overdue.sort((a, b) => a.at - b.at)
  const ordered = [...overdue.map((x) => x.u), ...shuffled(unseen, ctx.rand), ...shuffled(rest, ctx.rand)]
  const out: Question[] = []
  for (const u of ordered) {
    if (out.length >= count) break
    out.push(...u) // a case set may run past the count; it is never split
  }
  return out
}

export function displayOrder(q: Question, rand: () => number): Letter[] {
  const present = LETTERS.filter((l) => q.options[l])
  return q.shuffle ? shuffled(present, rand) : present
}

/** "Continue studying": due reviews, then weak-topic questions, then everything else (unseen first). Case sets stay whole. */
export function continueQuestions(bank: Question[], count: number, ctx: SelectCtx): Question[] {
  const out: Question[] = []
  const taken = new Set<string>()
  for (const scope of [{ kind: 'due' }, { kind: 'weak' }, { kind: 'random' }] as Scope[]) {
    const left = count - out.length
    if (left <= 0) break
    const pool = bank.filter((q) => !taken.has(q.id))
    for (const q of selectQuestions(pool, scope, left, ctx)) {
      if (!taken.has(q.id)) { taken.add(q.id); out.push(q) }
    }
  }
  return out
}
