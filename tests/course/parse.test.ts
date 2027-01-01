import { describe, expect, it } from 'vitest'
import { checkDiagram, parseLesson } from '../../src/course/parse'
import { lessonJson, SVG } from '../helpers/course'

const parse = (over: Record<string, unknown> = {}) => parseLesson(JSON.stringify(lessonJson(over)), 'course/lessons/01.json')

describe('parseLesson', () => {
  it('parses a valid lesson', () => {
    const { lesson, errors } = parse()
    expect(errors).toEqual([])
    expect(lesson!.steps).toHaveLength(6)
    expect(lesson!.items).toHaveLength(4)
    expect(lesson!.file).toBe('course/lessons/01.json')
    expect(lesson!.diagrams[0].parts[1].aliases).toEqual(['external oblique muscle'])
  })

  it('keeps a blank corner header in a table', () => {
    const { lesson, errors } = parse({ steps: [{ type: 'table', columns: ['', 'A', 'B'], rows: [{ cells: ['Row', '1', '2'], test: [2] }] }], items: [{ id: 'c', type: 'cell', step: 0, row: 0, col: 2 }] })
    expect(errors).toEqual([])
    expect((lesson!.steps[0] as any).columns).toEqual(['', 'A', 'B'])
  })

  it('keeps short answers a cell item accepts', () => {
    const { lesson, errors } = parse({ steps: [{ type: 'table', columns: ['A', 'B'], rows: [{ cells: ['Roots', 'S2, S3, S4'], test: [1] }] }], items: [{ id: 'c', type: 'cell', step: 0, row: 0, col: 1, aliases: ['S2-S4', ' S2 to S4 '] }] })
    expect(errors).toEqual([])
    expect(lesson!.items[0]).toMatchObject({ type: 'cell', aliases: ['S2-S4', 'S2 to S4'] })
  })

  it('rejects bad JSON', () => {
    const r = parseLesson('{nope', 'x.json')
    expect(r.lesson).toBeNull()
    expect(r.errors[0]).toMatch(/not valid json/i)
  })

  const bad: [string, Record<string, unknown>, RegExp][] = [
    ['an unknown step type', { steps: [{ type: 'video' }] }, /step 1.*type/i],
    ['more than 15 minutes', { minutes: 20 }, /minutes/i],
    ['a label item with an unknown part', { items: [{ id: 'x', type: 'label', diagram: 'wall', part: 'nope' }] }, /item x.*part/i],
    ['an item with an unknown diagram', { items: [{ id: 'x', type: 'label', diagram: 'other', part: 'eo' }] }, /item x.*diagram/i],
    ['a cell item pointing at a missing cell', { items: [{ id: 'x', type: 'cell', step: 2, row: 5, col: 0 }] }, /item x.*cell/i],
    ['a cell item pointing at a cell the lesson does not hide', { items: [{ id: 'x', type: 'cell', step: 2, row: 0, col: 0 }] }, /item x.*not.*tested|item x.*test/i],
    ['a build group with an unknown part', { steps: [{ type: 'build', diagram: 'wall', groups: [{ parts: ['zz'], note: '' }] }] }, /step 1.*zz/i],
    ['duplicate item ids', { items: [{ id: 'a', type: 'blank', text: 'x ___', answer: 'y', aliases: [] }, { id: 'a', type: 'blank', text: 'x ___', answer: 'y', aliases: [] }] }, /duplicate item/i],
    ['a blank without ___', { items: [{ id: 'b', type: 'blank', text: 'no gap', answer: 'y', aliases: [] }] }, /item b.*___/],
  ]
  for (const [name, over, msg] of bad) {
    it(`rejects ${name}`, () => {
      const r = parse(over)
      expect(r.lesson).toBeNull()
      expect(r.errors.join('\n')).toMatch(msg)
    })
  }
})

describe('checkDiagram', () => {
  const spec = lessonJson().diagrams[0] as any
  it('accepts a matching diagram', () => expect(checkDiagram(spec, SVG)).toEqual([]))
  it('flags a listed part missing from the svg', () => {
    expect(checkDiagram({ ...spec, parts: [...spec.parts, { id: 'ta', name: 'Transversus', aliases: [] }] }, SVG).join()).toMatch(/ta.*not in the drawing/i)
  })
  it('flags a part in the svg that is not listed', () => {
    expect(checkDiagram({ ...spec, parts: spec.parts.slice(0, 2) }, SVG).join()).toMatch(/io.*not listed/i)
  })
  it('flags more than 12 parts', () => {
    const parts = Array.from({ length: 13 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, aliases: [] }))
    const svg = `<svg>${parts.map((p) => `<path data-part="${p.id}"/>`).join('')}</svg>`
    expect(checkDiagram({ ...spec, parts }, svg).join()).toMatch(/12/)
  })
})

describe('checkLesson', () => {
  it('passes a lesson whose drawing, labels and build groups agree', async () => {
    const { checkLesson } = await import('../../src/course/parse')
    expect(checkLesson(parse().lesson!, new Map([['wall', SVG]]))).toEqual([])
  })
  it('flags a missing drawing, a part with no label, and build groups that disagree with the drawing', async () => {
    const { checkLesson } = await import('../../src/course/parse')
    const l = parse().lesson!
    expect(checkLesson(l, new Map()).join()).toMatch(/wall.*missing/)
    expect(checkLesson(l, new Map([['wall', SVG.replace('<text data-label="io" x="5" y="48">Internal oblique</text>', '')]])).join()).toMatch(/io.*no label/)
    const swapped = parse({ steps: [{ type: 'build', diagram: 'wall', groups: [{ parts: ['eo'], note: '' }, { parts: ['skin'], note: '' }, { parts: ['io'], note: '' }] }], items: [{ id: 'x', type: 'label', diagram: 'wall', part: 'eo' }] }).lesson!
    expect(checkLesson(swapped, new Map([['wall', SVG]])).join()).toMatch(/group 1/)
    const partial = parse({ steps: [{ type: 'build', diagram: 'wall', groups: [{ parts: ['skin'], note: '' }, { parts: ['eo'], note: '' }] }], items: [{ id: 'x', type: 'label', diagram: 'wall', part: 'eo' }] }).lesson!
    expect(checkLesson(partial, new Map([['wall', SVG]])).join()).toMatch(/io.*not in any build group/)
    expect(checkLesson(l, new Map([['wall', '<svg><rect']])).join()).toMatch(/not valid/)
  })
})
