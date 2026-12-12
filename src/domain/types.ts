export type Letter = 'A' | 'B' | 'C' | 'D' | 'E'
export const LETTERS: Letter[] = ['A', 'B', 'C', 'D', 'E']
export type SubjectCode =
  | 'BIOCHEM' | 'ANAT' | 'PHYSIO' | 'PATH' | 'PHARMA' | 'MICRO'
  | 'LEGMED' | 'PEDIA' | 'OB' | 'IM' | 'SURG' | 'PCM'
export type QuestionType = 'mcq' | 'image_mcq' | 'case_q'
export const QUESTION_TYPES: QuestionType[] = ['mcq', 'image_mcq', 'case_q']
export type Bloom = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create'

export interface Question {
  id: string
  subject: SubjectCode
  course: string
  topic: string
  bloom: Bloom
  stem: string
  options: Partial<Record<Letter, string>>
  answer: Letter
  explanation: string
  whyWrong: Partial<Record<Letter, string>>
  hook: string
  contrast: string
  source: string
  verified: boolean
  shuffle: boolean
  type: QuestionType
  /** Paths under media/ in the data repo. */
  media: string[]
  /** Case id; questions sharing it form a case set, in file row order. */
  case: string
  file: string
}

export type Confidence = 'sure' | 'unsure' | 'guessed'
export type Goal = { kind: 'count'; n: number } | { kind: 'topics'; topics: string[] } | { kind: 'clearDue' }

export type AttemptEvent = {
  kind: 'attempt'; id: string; at: string; device: string; sessionId: string; qid: string
  chosen: Letter | null; correct: boolean; confidence: Confidence; ms: number
  mode: 'tutor' | 'exam'; confusedWith?: string; wasDue: boolean
}
export type CheckinEvent = {
  kind: 'checkin'; id: string; at: string; device: string; date: string
  dayType: 'lockin' | 'light'; goal?: Goal
}
export type SessionEvent = {
  kind: 'session'; id: string; at: string; device: string; sessionId: string
  status: 'finished' | 'abandoned'; fixed: boolean; size: number
}
export type VerifyEvent = { kind: 'verify'; id: string; at: string; device: string; qid: string; verified: boolean }
export type FlagEvent = { kind: 'flag'; id: string; at: string; device: string; qid: string; note: string }
export type Event = AttemptEvent | CheckinEvent | SessionEvent | VerifyEvent | FlagEvent
