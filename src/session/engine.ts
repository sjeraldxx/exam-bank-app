import type { Confidence, Event, Letter, Question, SubjectCode } from '../domain/types'
import { newId } from '../events/log'
import { displayOrder } from './select'

export interface SessionConfig {
  questions: Question[]
  mode: 'tutor' | 'exam'
  fixed: boolean
  secondsPerItem: number
  device: string
  dueIds: Set<string>
  /** Whole-block time limit (mock board): replaces the per-question timer. */
  totalSeconds?: number
  /** Set when this session is one subject block of a mock board exam. */
  mock?: { mockId: string; subject: SubjectCode }
  /** Label shown on the review screen, e.g. "Today's plan". */
  label?: string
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
  emitted: boolean[]
  /** When each question was first shown (ms); keeps exam timers running across pause/resume. */
  itemStartedAt?: number[]
  /** Block clock (mock board): time used before the current stretch, and when the current stretch began (unset = paused). */
  blockUsedMs?: number
  blockResumedAt?: number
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
    emitted: cfg.questions.map(() => false),
    itemStartedAt: cfg.questions.map((_, i) => (i === 0 ? now : 0)),
    ...(cfg.totalSeconds ? { blockUsedMs: 0, blockResumedAt: now } : {}),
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
  const prev = s.answers[s.index]
  // A pick can be changed until confidence is rated; a timeout (null) never wipes a pick.
  if (prev && (prev.confidence || chosen === null)) return s
  const answers = [...s.answers]
  answers[s.index] = { chosen, ms: (prev?.ms ?? 0) + Math.max(0, now - s.lastMark), answeredAt: now }
  return { ...s, answers, lastMark: now }
}

export const rateConfidence = (s: SessionState, c: Confidence) => setCurrent(s, { confidence: c })
export const markConfused = (s: SessionState, topic: string) => setCurrent(s, { confusedWith: topic })

export function next(s: SessionState, now?: number): SessionState {
  const index = Math.min(s.index + 1, s.answers.length - 1)
  const at = now ?? s.lastMark
  const itemStartedAt = [...(s.itemStartedAt ?? s.answers.map(() => 0))]
  if (!itemStartedAt[index]) itemStartedAt[index] = at
  return { ...s, index, lastMark: at, itemStartedAt }
}

export function remainingSeconds(s: SessionState, cfg: SessionConfig, now: number): number {
  const started = s.itemStartedAt?.[s.index] || s.lastMark
  return Math.max(0, cfg.secondsPerItem - Math.floor((now - started) / 1000))
}

/** Seconds left on a whole-block clock; the clock stops while the session is paused. */
export function blockRemaining(s: SessionState, cfg: SessionConfig, now: number): number {
  if (!cfg.totalSeconds) return Infinity
  const used = (s.blockUsedMs ?? 0) + (s.blockResumedAt != null ? Math.max(0, now - s.blockResumedAt) : 0)
  return Math.max(0, cfg.totalSeconds - Math.floor(used / 1000))
}
export const blockUsedSeconds = (s: SessionState, cfg: SessionConfig, now: number) =>
  cfg.totalSeconds ? cfg.totalSeconds - blockRemaining(s, cfg, now) : 0
export const pauseBlock = (s: SessionState, now: number): SessionState =>
  s.blockResumedAt != null ? { ...s, blockUsedMs: (s.blockUsedMs ?? 0) + Math.max(0, now - s.blockResumedAt), blockResumedAt: undefined } : s
export const resumeBlock = (s: SessionState, now: number): SessionState => (s.blockResumedAt != null ? s : { ...s, blockResumedAt: now })

export const answeredCount = (s: SessionState) => s.answers.filter(Boolean).length

export function canEnd(s: SessionState, cfg: SessionConfig): boolean {
  return !cfg.fixed || answeredCount(s) === cfg.questions.length
}

export const isCorrect = (q: Question, d: AttemptDraft) => d.chosen === q.answer

function attemptEvents(s: SessionState, cfg: SessionConfig, onlyRated: boolean) {
  const events: Event[] = []
  const emitted = [...(s.emitted ?? s.answers.map(() => false))]
  s.answers.forEach((d, i) => {
    if (!d || emitted[i] || (onlyRated && !d.confidence)) return
    emitted[i] = true
    const q = cfg.questions[i]
    events.push({
      kind: 'attempt', id: newId(), at: new Date(d.answeredAt).toISOString(), device: cfg.device, sessionId: s.id,
      qid: q.id, chosen: d.chosen, correct: isCorrect(q, d), confidence: d.confidence ?? 'guessed', ms: d.ms,
      mode: cfg.mode, wasDue: cfg.dueIds.has(q.id), ...(d.confusedWith ? { confusedWith: d.confusedWith } : {}),
    })
  })
  return { events, emitted }
}

/** Record answered-and-rated questions now, so nothing is lost if iOS closes the app mid-session. */
export function flushAttempts(s: SessionState, cfg: SessionConfig): { state: SessionState; events: Event[] } {
  const { events, emitted } = attemptEvents(s, cfg, true)
  return { state: { ...s, emitted }, events }
}

function emit(s: SessionState, cfg: SessionConfig, status: 'finished' | 'abandoned', nowIso: string) {
  const { events, emitted } = attemptEvents(s, cfg, false)
  events.push({ kind: 'session', id: newId(), at: nowIso, device: cfg.device, sessionId: s.id, status, fixed: cfg.fixed, size: cfg.questions.length })
  if (cfg.mock && status === 'finished') {
    // Unanswered items in a mock block count as wrong, as on the board exam.
    const correct = s.answers.filter((d, i) => d && isCorrect(cfg.questions[i], d)).length
    events.push({
      kind: 'mockblock', id: newId(), at: nowIso, device: cfg.device, mockId: cfg.mock.mockId, sessionId: s.id,
      subject: cfg.mock.subject, total: cfg.questions.length, correct, secondsUsed: blockUsedSeconds(s, cfg, Date.parse(nowIso)),
    })
  }
  return { state: { ...s, status, emitted }, events }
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
