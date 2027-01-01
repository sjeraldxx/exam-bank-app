import { expect, it } from 'vitest'
import type { Event } from '../../src/domain/types'
import { lastReads, mergeRects, noteMarks, noteTags } from '../../src/notes/marks'
import { notesQuizPrompt, passagePrompt } from '../../src/claude/prompts'

const base = (at: string) => ({ id: at, at, device: 'p', sha: 'S' })
it('keeps the latest state of each mark, drops deleted ones, orders by page', () => {
  const evs: Event[] = [
    { ...base('1'), kind: 'notemark', markId: 'a', type: 'highlight', page: 3, text: 'x', rects: [{ x: 0, y: 0.5, w: 0.1, h: 0.02 }] },
    { ...base('2'), kind: 'notemark', markId: 'b', type: 'bookmark', page: 1 },
    { ...base('3'), kind: 'notemark', markId: 'c', type: 'bookmark', page: 2 },
    { ...base('4'), kind: 'notemark', markId: 'c', type: 'bookmark', page: 2, deleted: true },
  ]
  expect(noteMarks(evs).get('S')!.map((m) => m.markId)).toEqual(['b', 'a'])
})
it('keeps the latest subject tag and clears with null', () => {
  expect(noteTags([{ ...base('1'), kind: 'notetag', subject: 'PATH' }, { ...base('2'), kind: 'notetag', subject: 'IM' }]).get('S')).toBe('IM')
  expect(noteTags([{ ...base('1'), kind: 'notetag', subject: 'PATH' }, { ...base('2'), kind: 'notetag', subject: null }]).has('S')).toBe(false)
  expect(lastReads([{ ...base('1'), kind: 'noteread', page: 4 }, { ...base('2'), kind: 'noteread', page: 9 }]).get('S')!.page).toBe(9)
})
it('merges selection rectangles into one band per line', () => {
  const out = mergeRects([{ x: 0.1, y: 0.2, w: 0.1, h: 0.02 }, { x: 0.205, y: 0.201, w: 0.1, h: 0.02 }, { x: 0.1, y: 0.25, w: 0.3, h: 0.02 }, { x: 0.5, y: 0.5, w: 0, h: 0 }])
  expect(out).toHaveLength(2)
  expect(out[0].x).toBeCloseTo(0.1)
  expect(out[0].w).toBeCloseTo(0.205)
})
it('builds passage and page-quiz prompts', () => {
  expect(passagePrompt('Renal', 4, 'IgA deposits')).toContain('From: Renal, page 4')
  const q = notesQuizPrompt('Renal', 2, 3, ['Nephrotic text', 'Membranous text'], 10, 'PATH')
  expect(q).toContain('pages 2–3')
  expect(q).toContain('--- Page 3 ---\nMembranous text')
  expect(q).toContain('using subject PATH')
})
