import type { Confidence, Event, Letter, Question } from '../domain/types'
import { newId } from '../events/log'
import { displayOrder } from './select'

export interface SessionConfig {
  questions: Question[]
  mode: 'tutor' | 'exam'
  fixed: boolean
  secondsPerItem: number
  device: string
  dueIds: Set<string>
}
export interface AttemptDraft { chosen: Letter | null; confidence?: Confidence; ms: number; answeredAt: number; confusedWith?: string }
export interface SessionState {
  id: string
  index: number
  orders: Letter[][]
  answers: (AttemptDraft | null)[]
  status: 'active' | 'paused' | 'finished' | 'abandoned'
  startedAt: number
  lastMark: number
}

export function startSession(cfg: SessionConfig, rand: () => number, now: number): SessionState {
  return {
    id: newId(),
    index: 0,
    orders: cfg.questions.map((q) => displayOrder(q, rand)),
    answers: cfg.questions.map(() => null),
    status: 'active',
    startedAt: now,
    lastMark: now,
  }
}

const setCurrent = (s: SessionState, patch: Partial<AttemptDraft>): SessionState => {
  const cur = s.answers[s.index]
  if (!cur) return s
  const answers = [...s.answers]
  answers[s.index] = { ...cur, ...patch }
  return { ...s, answers }
}

export function answer(s: SessionState, _cfg: SessionConfig, chosen: Letter | null, now: number): SessionState {
  if (s.answers[s.index]) return s
  const answers = [...s.answers]
  answers[s.index] = { chosen, ms: Math.max(0, now - s.lastMark), answeredAt: now }
  return { ...s, answers, lastMark: now }
}

export const rateConfidence = (s: SessionState, c: Confidence) => setCurrent(s, { confidence: c })
export const markConfused = (s: SessionState, topic: string) => setCurrent(s, { confusedWith: topic })

export function next(s: SessionState, now?: number): SessionState {
  const index = Math.min(s.index + 1, s.answers.length - 1)
  return { ...s, index, lastMark: now ?? s.lastMark }
}

export const answeredCount = (s: SessionState) => s.answers.filter(Boolean).length

export function canEnd(s: SessionState, cfg: SessionConfig): boolean {
  return !cfg.fixed || answeredCount(s) === cfg.questions.length
}

export const isCorrect = (q: Question, d: AttemptDraft) => d.chosen === q.answer

function emit(s: SessionState, cfg: SessionConfig, status: 'finished' | 'abandoned', nowIso: string) {
  const events: Event[] = []
  s.answers.forEach((d, i) => {
    if (!d) return
    const q = cfg.questions[i]
    events.push({
      kind: 'attempt', id: newId(), at: new Date(d.answeredAt).toISOString(), device: cfg.device, sessionId: s.id,
      qid: q.id, chosen: d.chosen, correct: isCorrect(q, d), confidence: d.confidence ?? 'guessed', ms: d.ms,
      mode: cfg.mode, wasDue: cfg.dueIds.has(q.id), ...(d.confusedWith ? { confusedWith: d.confusedWith } : {}),
    })
  })
  events.push({ kind: 'session', id: newId(), at: nowIso, device: cfg.device, sessionId: s.id, status, fixed: cfg.fixed, size: cfg.questions.length })
  return { state: { ...s, status }, events }
}

export const finish = (s: SessionState, cfg: SessionConfig, nowIso: string) => emit(s, cfg, 'finished', nowIso)
export const abandon = (s: SessionState, cfg: SessionConfig, nowIso: string) => emit(s, cfg, 'abandoned', nowIso)

export function reviewItems(s: SessionState, cfg: SessionConfig) {
  const out: { question: Question; draft: AttemptDraft; correct: boolean }[] = []
  s.answers.forEach((d, i) => {
    if (!d) return
    const q = cfg.questions[i]
    const correct = isCorrect(q, d)
    if (!correct || (d.confidence ?? 'guessed') === 'guessed') out.push({ question: q, draft: d, correct })
  })
  return out
}
