/** One structure in a diagram: its id in the SVG (data-part / data-label) and the names that count as right. */
export interface DiagramPart { id: string; name: string; aliases: string[] }
export interface DiagramSpec { id: string; title: string; parts: DiagramPart[] }

export type Step =
  | { type: 'diagram'; diagram: string; caption: string }
  | { type: 'build'; diagram: string; groups: { parts: string[]; note: string }[] }
  | { type: 'table'; columns: string[]; rows: { cells: string[]; test?: number[] }[] }
  | { type: 'mnemonic'; mnemonic: string; expansion: string[]; tip?: string }
  | { type: 'surgeon'; text: string }
  | { type: 'clinical'; text: string }
  | { type: 'note'; text: string }

export type RecallItem =
  | { id: string; type: 'label'; diagram: string; part: string }
  | { id: string; type: 'blank'; text: string; answer: string; aliases: string[]; wrong?: string[] }
  | { id: string; type: 'order'; prompt: string; sequence: string[] }
  | { id: string; type: 'cell'; step: number; row: number; col: number; aliases?: string[] }

export type CourseId = 'anatomy' | 'pharmacology' | 'microbiology'

export interface Lesson {
  id: string
  /** Which guided course the lesson belongs to (anatomy when not given). */
  course: CourseId
  unit: string
  /** Position of the unit in the course (surgery-first order). */
  unitOrder: number
  /** Position of the lesson within its unit. */
  order: number
  title: string
  /** anatomy / core: the content; surgery / clinical: a memory lesson for the wards. */
  kind: 'anatomy' | 'surgery' | 'core' | 'clinical'
  minutes: number
  goal: string
  leaveOut: string
  diagrams: DiagramSpec[]
  steps: Step[]
  items: RecallItem[]
  sources: string[]
  verified: boolean
  file: string
}

export const MAX_PARTS = 12
export const MAX_MINUTES = 15
/** Key of a recall item across the course. */
export const itemKey = (lessonId: string, itemId: string) => `${lessonId}/${itemId}`
