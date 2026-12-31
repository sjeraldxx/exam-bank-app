import { LETTERS, type Question } from '../domain/types'

export type ListenMode = 'hooks' | 'questions'

export interface Utterance { text: string; pauseAfterMs: number; kind: 'stem' | 'option' | 'answer' | 'hook' | 'topic' }

/** Makes abbreviations easier for a speech engine to read. */
export function speakable(text: string): string {
  return text
    .replace(/→/g, ' leads to ')
    .replace(/≥/g, ' at least ')
    .replace(/≤/g, ' at most ')
    .replace(/±/g, ' plus or minus ')
    .replace(/\bvs\.?\b/g, 'versus')
    .replace(/\be\.g\.,?/g, 'for example,')
    .replace(/\bi\.e\.,?/g, 'that is,')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * What to say for one question.
 * hooks: topic, the memory hook (or the answer if there is no hook).
 * questions: the stem and options, a pause to think, then the answer and the hook.
 */
export function scriptFor(q: Question, mode: ListenMode, thinkMs = 5000): Utterance[] {
  const out: Utterance[] = [{ text: speakable(q.topic), pauseAfterMs: 400, kind: 'topic' }]
  if (mode === 'hooks') {
    out.push({ text: speakable(q.hook || `${q.options[q.answer]}.`), pauseAfterMs: 1500, kind: 'hook' })
    return out
  }
  out.push({ text: speakable(q.stem), pauseAfterMs: 600, kind: 'stem' })
  for (const l of LETTERS) if (q.options[l]) out.push({ text: speakable(`${l}. ${q.options[l]}`), pauseAfterMs: 350, kind: 'option' })
  out[out.length - 1].pauseAfterMs = thinkMs
  out.push({ text: speakable(`The answer is ${q.answer}. ${q.options[q.answer]}.`), pauseAfterMs: 500, kind: 'answer' })
  if (q.hook) out.push({ text: speakable(q.hook), pauseAfterMs: 1500, kind: 'hook' })
  else out[out.length - 1].pauseAfterMs = 1500
  return out
}
