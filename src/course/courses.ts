import type { Event, SubjectCode } from '../domain/types'
import type { CourseId, Lesson } from './types'

export interface CourseInfo { id: CourseId; title: string; short: string; subject: SubjectCode; blurb: string }

/** The guided courses, in the order they are shown. */
export const COURSES: CourseInfo[] = [
  { id: 'anatomy', title: 'Anatomy for surgery', short: 'Anatomy', subject: 'ANAT', blurb: 'Anatomy for surgery, in small lessons.' },
  { id: 'pharmacology', title: 'Pharmacology', short: 'Pharmacology', subject: 'PHARMA', blurb: 'Drug classes that are easy to mix up, one small lesson at a time.' },
  { id: 'microbiology', title: 'Microbiology', short: 'Microbiology', subject: 'MICRO', blurb: 'Organisms sorted so they stick: what they look like, what they do, what kills them.' },
]
export const COURSE_IDS = COURSES.map((c) => c.id)
export const courseInfo = (id: CourseId) => COURSES.find((c) => c.id === id)!

export function coursesWithLessons(lessons: Lesson[]): CourseInfo[] {
  const have = new Set(lessons.map((l) => l.course))
  return COURSES.filter((c) => have.has(c.id))
}

/**
 * The course the Today list and the Study card lead with: one whose subject the next exam covers, else the course
 * studied most recently, else the first course that has lessons.
 */
export function pickCourse(lessons: Lesson[], events: Event[], coverage?: { subjects?: SubjectCode[]; topics?: string[] }): CourseId {
  const present = coursesWithLessons(lessons)
  if (!present.length) return 'anatomy'
  const covered = present.find((c) => coverage?.subjects?.includes(c.subject))
  if (covered) return covered.id
  const courseOf = new Map(lessons.map((l) => [l.id, l.course]))
  let best: { at: string; course: CourseId } | null = null
  for (const e of events) if ((e.kind === 'lessonstep' || e.kind === 'lessondone') && courseOf.has(e.lessonId) && (!best || e.at > best.at)) best = { at: e.at, course: courseOf.get(e.lessonId)! }
  return best?.course ?? present[0].id
}
