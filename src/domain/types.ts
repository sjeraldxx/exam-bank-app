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
  /** Row in its CSV file (header = row 1); orders case sets. */
  row: number
  file: string
}

export type Confidence = 'sure' | 'unsure' | 'guessed'
export type Goal = { kind: 'count'; n: number } | { kind: 'topics'; topics: string[] } | { kind: 'clearDue' } | { kind: 'osce'; n: number }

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
export type VerifyEvent = { kind: 'verify'; id: string; at: string; device: string; qid: string; verified: boolean; source?: { path: string; page: number } }
export type FlagEvent = { kind: 'flag'; id: string; at: string; device: string; qid: string; note: string }
export type ProfileEvent = { kind: 'profile'; id: string; at: string; device: string; name: string }

/** Exam dates to count down to; the latest plan event wins. */
export interface ExamDate { label: string; date: string; coverage?: { subjects: SubjectCode[]; topics: string[] } }
export type PlanEvent = { kind: 'plan'; id: string; at: string; device: string; exams: ExamDate[] }

/** Why a question was missed, tagged after the fact; the latest tag per session and question wins. */
export type MissReason = 'gap' | 'misread' | 'changed' | 'time'
export const MISS_REASONS: MissReason[] = ['gap', 'misread', 'changed', 'time']
export type MissTagEvent = { kind: 'misstag'; id: string; at: string; device: string; sessionId: string; qid: string; reason: MissReason }

/** A mock board exam: one start event, then one block event per subject taken. */
export type MockStartEvent = { kind: 'mock'; id: string; at: string; device: string; mockId: string; itemsPerSubject: number; minutesPer100: number }
export type MockBlockEvent = {
  kind: 'mockblock'; id: string; at: string; device: string; mockId: string; sessionId: string
  subject: SubjectCode; total: number; correct: number; secondsUsed: number
}

/** A bookmark or highlight in a note (by the PDF's content sha); the latest event per markId wins. */
export interface MarkRect { x: number; y: number; w: number; h: number }
export type NoteMarkEvent = {
  kind: 'notemark'; id: string; at: string; device: string; sha: string; markId: string
  type: 'bookmark' | 'highlight'; page: number; text?: string; rects?: MarkRect[]; deleted?: boolean
}
/** The PLE subject a note is about; the latest tag per note wins (null clears it). */
export type NoteTagEvent = { kind: 'notetag'; id: string; at: string; device: string; sha: string; subject: SubjectCode | null }
/** Where reading stopped, recorded when a note is closed, so other devices open at the same page. */
export type NoteReadEvent = { kind: 'noteread'; id: string; at: string; device: string; sha: string; page: number }

/** The weekly schedule template; the latest one wins. */
export type TemplateEvent = { kind: 'template'; id: string; at: string; device: string; template: import('../planner/types').Template }
/** How a date is run (class week, normal day, exam, rest); the latest per date wins. */
export type DayTypeEvent = { kind: 'daytype'; id: string; at: string; device: string; date: string; dayType: import('../planner/types').DayType }
/** A one-day change to a template block: skip it, change its time, or undo changes. Latest per date and block wins. */
export type BlockEditEvent = { kind: 'blockedit'; id: string; at: string; device: string; date: string; ref: string; action: 'skip' | 'time' | 'restore'; start?: string; end?: string }
/** Something added to the calendar: a timed event, or a task for a day or a week. Latest per itemId wins. */
export type CalItemEvent = {
  kind: 'calitem'; id: string; at: string; device: string; itemId: string; itemKind: 'event' | 'task'
  date: string; title: string; start?: string; end?: string; scope?: 'day' | 'week'; category?: import('../planner/types').Category
  subject?: SubjectCode; alert?: number; deleted?: boolean
}
/** Done, partly done or skipped, for a block or item on a date; status null clears it. */
export type BlockStatusEvent = { kind: 'blockstatus'; id: string; at: string; device: string; date: string; ref: string; status: 'done' | 'partial' | 'skipped' | null; reason?: string }

/** Where you are in a course lesson (the step you last saw). */
export type LessonStepEvent = { kind: 'lessonstep'; id: string; at: string; device: string; lessonId: string; step: number }
/** A course lesson finished; its recall items join your reviews. */
export type LessonDoneEvent = { kind: 'lessondone'; id: string; at: string; device: string; lessonId: string }
/** Your self-grade for one recall item ("<lessonId>/<itemId>"). */
export type RecallEvent = { kind: 'recall'; id: string; at: string; device: string; itemId: string; rating: 'again' | 'hard' | 'good' }

/** Your own explanation of a question's idea, written after the answer was shown. */
export type TeachbackEvent = { kind: 'teachback'; id: string; at: string; device: string; qid: string; text: string }
/** Weekly targets; the latest one counts. 0 = no target. */
export type GoalsEvent = { kind: 'goals'; id: string; at: string; device: string; questionsPerWeek: number; studyHoursPerWeek: number }
/** estimate: a suggested date not yet changed by you. */
export interface Milestone { id: string; title: string; date: string; focus: string; estimate?: boolean }
/** The road to the PLE; the latest one replaces the earlier list. */
export type RoadmapEvent = { kind: 'roadmap'; id: string; at: string; device: string; milestones: Milestone[] }

export type Event =
  | AttemptEvent | CheckinEvent | SessionEvent | VerifyEvent | FlagEvent | OsceEvent | ProfileEvent
  | PlanEvent | MissTagEvent | MockStartEvent | MockBlockEvent | NoteMarkEvent | NoteTagEvent | NoteReadEvent
  | TemplateEvent | DayTypeEvent | BlockEditEvent | CalItemEvent | BlockStatusEvent
  | LessonStepEvent | LessonDoneEvent | RecallEvent | TeachbackEvent | GoalsEvent | RoadmapEvent

// ── OSCE (phase 3) ──────────────────────────────────────────────
export type Ward = 'IM' | 'PEDIA' | 'OB' | 'SURG' | 'FCM' | 'PSYCH'
export const WARDS: Ward[] = ['IM', 'PEDIA', 'OB', 'SURG', 'FCM', 'PSYCH']
export type StationType = 'history' | 'pe' | 'data' | 'management' | 'counseling'
export const STATION_TYPES: StationType[] = ['history', 'pe', 'data', 'management', 'counseling']
export type Commonness = 'common' | 'uncommon' | 'rare'
export const COMMONNESS: Commonness[] = ['common', 'uncommon', 'rare']
export type Section = 'history' | 'pe' | 'data' | 'assessment' | 'plan' | 'counseling' | 'communication'
export const SECTIONS: Section[] = ['history', 'pe', 'data', 'assessment', 'plan', 'counseling', 'communication']
/** Sections the scripted patient reveals when asked; the rest are self-checked after the write-up. */
export const REVEALABLE: Section[] = ['history', 'pe', 'data']

export interface StationItem {
  id: string
  section: Section
  label: string
  critical: boolean
  triggers: string[]
  response: string
  media: string[]
}
export interface Station {
  id: string
  ward: Ward
  type: StationType
  commonness: Commonness
  title: string
  minutes: number
  brief: string
  patient: { name: string; age: number; sex: 'M' | 'F'; opening: string; demeanor: string }
  items: StationItem[]
  fallback: string
  expected: { assessment: string[]; plan: string[] }
  teaching: string
  media: string[]
  sources: string
  verified: boolean
  file: string
}

export type ItemResult = 'auto' | 'self' | 'missed'
export type OsceEvent = {
  kind: 'osce'; id: string; at: string; device: string
  stationId: string; ward: Ward; type: StationType; mode: 'app' | 'self' | 'claude'
  items: Record<string, ItemResult>; score: number; criticalMissed: string[]; global: number; secondsUsed: number
}
