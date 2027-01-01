import { describe, expect, it } from 'vitest'
import { parseLesson } from '../../src/course/parse'
import { COURSES, coursesWithLessons, pickCourse } from '../../src/course/courses'
import { lessonJson } from '../helpers/course'

const parse = (over: Record<string, unknown>) => parseLesson(JSON.stringify(lessonJson(over)), 'course/lessons/x.json')

describe('lesson course and kind', () => {
  it('defaults to the anatomy course', () => {
    expect(parse({}).lesson!.course).toBe('anatomy')
  })
  it('accepts pharmacology and microbiology lessons, core and clinical kinds, and a clinic step', () => {
    const r = parse({ course: 'pharmacology', kind: 'clinical', steps: [...lessonJson().steps, { type: 'clinical', text: 'Give atropine first.' }] })
    expect(r.errors).toEqual([])
    expect(r.lesson).toMatchObject({ course: 'pharmacology', kind: 'clinical' })
    expect(r.lesson!.steps.at(-1)).toEqual({ type: 'clinical', text: 'Give atropine first.' })
    expect(parse({ course: 'microbiology', kind: 'core' }).errors).toEqual([])
  })
  it('rejects an unknown course', () => {
    expect(parse({ course: 'dance' }).errors.join()).toMatch(/course/i)
  })
})

const L = (id: string, course: string) => ({ id, course, unitOrder: 1, order: 1 }) as any

describe('courses', () => {
  it('lists only courses that have lessons, in course order', () => {
    expect(coursesWithLessons([L('p1', 'pharmacology'), L('a1', 'anatomy')]).map((c) => c.id)).toEqual(['anatomy', 'pharmacology'])
    expect(COURSES.map((c) => c.id)).toEqual(['anatomy', 'pharmacology', 'microbiology'])
  })
  it("picks the course for the next exam's coverage, else the one studied last, else the first", () => {
    const lessons = [L('a1', 'anatomy'), L('p1', 'pharmacology'), L('m1', 'microbiology')]
    expect(pickCourse(lessons, [], { subjects: ['PHARMA'], topics: [] })).toBe('pharmacology')
    const ev = [{ kind: 'lessonstep', lessonId: 'm1', at: '2027-01-01T00:00:00Z' }, { kind: 'lessonstep', lessonId: 'a1', at: '2026-12-01T00:00:00Z' }] as any
    expect(pickCourse(lessons, ev)).toBe('microbiology')
    expect(pickCourse(lessons, [])).toBe('anatomy')
  })
})
