import type { SubjectCode } from '../domain/types'

/** What a block is for; decides its color, whether it can shift, and whether it counts as study time. */
export type Category =
  | 'class' | 'commute' | 'meal' | 'exercise' | 'routine' | 'sleep' | 'chore' | 'leisure' | 'free'
  | 'review' | 'preview' | 'deep' | 'bank' | 'mock' | 'planning'

export const STUDY: Category[] = ['review', 'preview', 'deep', 'bank', 'mock', 'planning']
/** Blocks that move out of the way when something new is added to a day. */
export const FLEXIBLE: Category[] = [...STUDY, 'free', 'leisure', 'chore']

export const CATEGORY_LABEL: Record<Category, string> = {
  class: 'Class', commute: 'Commute', meal: 'Meal', exercise: 'Exercise', routine: 'Routine', sleep: 'Sleep',
  chore: 'Chore', leisure: 'Leisure', free: 'Free time', review: 'Review', preview: 'Preview', deep: 'Deep review',
  bank: 'Question bank', mock: 'Mock exam', planning: 'Planning',
}

/**
 * One block of the weekly template.
 * weekdays: 0 = Sunday … 6 = Saturday. weeks: only in these weeks of the term (1-based, inclusive).
 */
export interface TemplateBlock {
  id: string
  title: string
  start: string // HH:MM, 24-hour
  end: string // HH:MM; "24:00" allowed; an end before the start means it runs past midnight
  category: Category
  weekdays: number[]
  subject?: SubjectCode
  /** Course name shown with the block, e.g. "Family & Community Health 2". */
  course?: string
  /** Minutes before the start to remind; undefined = no reminder. */
  alert?: number
  weeks?: [number, number]
  note?: string
}

/** How a date is run: the regular class week, a plain routine day, an exam day or a rest day. */
export type DayType = 'regular' | 'normal' | 'exam' | 'rest'
export const DAY_TYPE_LABEL: Record<DayType, string> = { regular: 'Class week', normal: 'Normal day', exam: 'Exam day', rest: 'Rest day' }
export const DAY_TYPE_HELP: Record<DayType, string> = {
  regular: 'Your class schedule for this weekday',
  normal: 'Routine and study, no classes (holidays, suspended classes)',
  exam: 'Light review, the exam, and recovery',
  rest: 'Meals, rest and a short review only',
}

export interface Template {
  version: 1
  /** First day of the term (a Monday) and its length in weeks; the exam period follows. */
  termStart: string
  termWeeks: number
  termName: string
  days: Record<DayType, TemplateBlock[]>
}

/** A block placed on a specific date, after template, day type and one-day changes. */
export interface DayBlock {
  ref: string // template block id, or calendar item id
  source: 'template' | 'item'
  title: string
  start: number // minutes from midnight
  end: number
  category: Category
  subject?: SubjectCode
  course?: string
  alert?: number
  /** Changed for this date only (moved or shortened). */
  edited?: boolean
  note?: string
}

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}
export const fromMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** "7:30 am", "12 nn", "12 mn", in the style used on Philippine schedules. */
export function clock(m: number): string {
  const mm = ((m % 1440) + 1440) % 1440
  const h = Math.floor(mm / 60)
  const min = mm % 60
  if (min === 0 && h === 12) return '12 nn'
  if (min === 0 && h === 0) return '12 mn'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${min ? `:${String(min).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}
