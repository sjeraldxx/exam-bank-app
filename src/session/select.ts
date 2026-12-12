import { BLOOM_LOWER } from '../domain/config'
import { LETTERS, type Letter, type Question, type SubjectCode } from '../domain/types'
import type { CardState } from '../srs/scheduler'

export type Scope =
  | { kind: 'due' } | { kind: 'weak' } | { kind: 'random' } | { kind: 'unverified' }
  | { kind: 'filter'; subjects?: SubjectCode[]; courses?: string[]; topics?: string[]; bloom?: 'lower' | 'higher' }

export interface SelectCtx { schedule: Map<string, CardState>; weakTopics: Set<string>; now: Date; rand: () => number }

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
    case 'weak': return ctx.weakTopics.has(q.topic)
    case 'unverified': return !q.verified
    case 'random': return true
    case 'filter': {
      if (scope.subjects?.length && !scope.subjects.includes(q.subject)) return false
      if (scope.courses?.length && !scope.courses.includes(q.course)) return false
      if (scope.topics?.length && !scope.topics.includes(q.topic)) return false
      if (scope.bloom === 'lower' && !BLOOM_LOWER.includes(q.bloom)) return false
      if (scope.bloom === 'higher' && BLOOM_LOWER.includes(q.bloom)) return false
      return true
    }
  }
}

export function selectQuestions(bank: Question[], scope: Scope, count: number, ctx: SelectCtx): Question[] {
  const pool = bank.filter((q) => inScope(q, scope, ctx))
  const now = ctx.now.getTime()
  const overdue: Question[] = []
  const unseen: Question[] = []
  const rest: Question[] = []
  for (const q of pool) {
    const s = ctx.schedule.get(q.id)
    if (!s) unseen.push(q)
    else if (s.due.getTime() <= now) overdue.push(q)
    else rest.push(q)
  }
  overdue.sort((a, b) => ctx.schedule.get(a.id)!.due.getTime() - ctx.schedule.get(b.id)!.due.getTime())
  const ordered = [...overdue, ...shuffled(unseen, ctx.rand), ...shuffled(rest, ctx.rand)]
  return ordered.slice(0, Math.max(0, Math.min(count, ordered.length)))
}

export function displayOrder(q: Question, rand: () => number): Letter[] {
  const present = LETTERS.filter((l) => q.options[l])
  return q.shuffle ? shuffled(present, rand) : present
}
