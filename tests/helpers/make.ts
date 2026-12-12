import type { AttemptEvent, Confidence, Question } from '../../src/domain/types'

let n = 0
export function q(over: Partial<Question> = {}): Question {
  n++
  return {
    id: `Q${n}`, subject: 'ANAT', course: 'Gross Anatomy', topic: 'Upper limb', bloom: 'remember',
    stem: `Stem ${n}`, options: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'A', explanation: 'x',
    whyWrong: {}, hook: '', contrast: '', source: '', verified: false, shuffle: true, type: 'mcq', media: [], case: '', row: 0, file: 'f.csv',
    ...over,
  }
}
export function att(qid: string, at: string, correct: boolean, confidence: Confidence = 'sure', over: Partial<AttemptEvent> = {}): AttemptEvent {
  n++
  return {
    kind: 'attempt', id: `e${n}`, at, device: 'phone', sessionId: 's', qid, chosen: correct ? 'A' : 'B',
    correct, confidence, ms: 1000, mode: 'tutor', wasDue: false, ...over,
  }
}
export function seq(seed = 1) {
  let s = seed
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}
