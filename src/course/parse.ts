import { COURSE_IDS } from './courses'
import { sanitizeSvg } from './svg'
import { MAX_MINUTES, MAX_PARTS, type DiagramSpec, type Lesson, type RecallItem, type Step } from './types'

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : NaN)

/** Reads a lesson file. Any problem rejects the whole lesson, so a half-broken lesson never reaches the player. */
export function parseLesson(text: string, file: string): { lesson: Lesson | null; errors: string[] } {
  let j: any
  try {
    j = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (e) {
    return { lesson: null, errors: [`Not valid JSON: ${(e as Error).message}`] }
  }
  const errors: string[] = []
  const need = (cond: boolean, msg: string) => { if (!cond) errors.push(msg) }
  for (const k of ['id', 'unit', 'title', 'goal', 'leaveOut']) need(!!str(j?.[k]), `${k} is missing`)
  need(['anatomy', 'surgery', 'core', 'clinical'].includes(j?.kind), 'kind must be anatomy, surgery, core or clinical')
  const course = j?.course ?? 'anatomy'
  need(COURSE_IDS.includes(course), `course must be one of ${COURSE_IDS.join(', ')}`)
  need(Number.isInteger(j?.unitOrder) && Number.isInteger(j?.order), 'unitOrder and order must be whole numbers')
  const minutes = Number(j?.minutes)
  need(minutes > 0 && minutes <= MAX_MINUTES, `minutes must be between 1 and ${MAX_MINUTES}`)

  const diagrams: DiagramSpec[] = (Array.isArray(j?.diagrams) ? j.diagrams : []).map((d: any) => ({
    id: str(d?.id), title: str(d?.title),
    parts: (Array.isArray(d?.parts) ? d.parts : []).map((p: any) => ({ id: str(p?.id), name: str(p?.name), aliases: strs(p?.aliases) })),
  }))
  const dmap = new Map(diagrams.map((d) => [d.id, d]))
  diagrams.forEach((d, i) => {
    need(!!d.id, `diagram ${i + 1}: id is missing`)
    need(d.parts.length > 0 && d.parts.every((p) => p.id && p.name), `diagram ${d.id || i + 1}: every part needs an id and a name`)
    need(d.parts.length <= MAX_PARTS, `diagram ${d.id}: more than ${MAX_PARTS} parts`)
  })
  const partOk = (diagram: string, part: string) => !!dmap.get(diagram)?.parts.some((p) => p.id === part)

  const steps: Step[] = []
  ;(Array.isArray(j?.steps) ? j.steps : []).forEach((s: any, i: number) => {
    const at = `step ${i + 1}`
    switch (s?.type) {
      case 'diagram':
        need(dmap.has(str(s.diagram)), `${at}: unknown diagram ${str(s.diagram)}`)
        steps.push({ type: 'diagram', diagram: str(s.diagram), caption: str(s.caption) })
        break
      case 'build': {
        const groups = (Array.isArray(s.groups) ? s.groups : []).map((g: any) => ({ parts: strs(g?.parts), note: str(g?.note) }))
        need(dmap.has(str(s.diagram)), `${at}: unknown diagram ${str(s.diagram)}`)
        need(groups.length > 0, `${at}: a build needs groups`)
        for (const g of groups) for (const p of g.parts) need(partOk(str(s.diagram), p), `${at}: unknown part ${p}`)
        steps.push({ type: 'build', diagram: str(s.diagram), groups })
        break
      }
      case 'table': {
        const columns: string[] = Array.isArray(s.columns) ? s.columns.map((c: unknown) => (typeof c === 'string' ? c.trim() : '')) : []
        const rows = (Array.isArray(s.rows) ? s.rows : []).map((r: any) => ({
          cells: Array.isArray(r?.cells) ? r.cells.map((c: unknown) => (typeof c === 'string' ? c.trim() : '')) : [],
          ...(Array.isArray(r?.test) ? { test: r.test.filter((n: unknown) => Number.isInteger(n)) } : {}),
        }))
        need(columns.some(Boolean) && rows.length > 0, `${at}: a table needs columns and rows`)
        rows.forEach((r: { cells: string[] }, ri: number) => need(r.cells.length === columns.length, `${at}: row ${ri + 1} has ${r.cells.length} cells, expected ${columns.length}`))
        steps.push({ type: 'table', columns, rows })
        break
      }
      case 'mnemonic':
        need(!!str(s.mnemonic), `${at}: mnemonic is missing`)
        steps.push({ type: 'mnemonic', mnemonic: str(s.mnemonic), expansion: strs(s.expansion), ...(str(s.tip) ? { tip: str(s.tip) } : {}) })
        break
      case 'surgeon':
      case 'clinical':
      case 'note':
        need(!!str(s.text), `${at}: text is missing`)
        steps.push({ type: s.type, text: str(s.text) })
        break
      default:
        errors.push(`${at}: unknown type ${JSON.stringify(s?.type)}`)
    }
  })
  need(steps.length > 0, 'a lesson needs steps')

  const items: RecallItem[] = []
  const seen = new Set<string>()
  ;(Array.isArray(j?.items) ? j.items : []).forEach((it: any) => {
    const id = str(it?.id)
    const at = `item ${id || '?'}`
    need(!!id, 'an item is missing its id')
    if (id && seen.has(id)) errors.push(`duplicate item id ${id}`)
    seen.add(id)
    switch (it?.type) {
      case 'label':
        if (!dmap.has(str(it.diagram))) errors.push(`${at}: unknown diagram ${str(it.diagram)}`)
        else need(partOk(str(it.diagram), str(it.part)), `${at}: unknown part ${str(it.part)}`)
        items.push({ id, type: 'label', diagram: str(it.diagram), part: str(it.part) })
        break
      case 'blank':
        need(str(it.text).includes('___'), `${at}: the text needs a ___ gap`)
        need(!!str(it.answer), `${at}: answer is missing`)
        items.push({ id, type: 'blank', text: str(it.text), answer: str(it.answer), aliases: strs(it.aliases), ...(strs(it.wrong).length ? { wrong: strs(it.wrong) } : {}) })
        break
      case 'order': {
        const sequence = strs(it.sequence)
        need(sequence.length >= 3 && sequence.length <= 7, `${at}: an order item needs 3 to 7 entries`)
        items.push({ id, type: 'order', prompt: str(it.prompt), sequence })
        break
      }
      case 'cell': {
        const step = steps[int(it.step)]
        const cell = step?.type === 'table' ? step.rows[int(it.row)]?.cells[int(it.col)] : undefined
        need(!!cell, `${at}: that table cell does not exist`)
        if (cell && step?.type === 'table') need((step.rows[int(it.row)].test ?? []).includes(int(it.col)), `${at}: that cell is not tested in the lesson (add its column to the row's test list)`)
        items.push({ id, type: 'cell', step: int(it.step), row: int(it.row), col: int(it.col), ...(strs(it.aliases).length ? { aliases: strs(it.aliases) } : {}) })
        break
      }
      default:
        errors.push(`${at}: unknown type ${JSON.stringify(it?.type)}`)
    }
  })
  need(items.length > 0, 'a lesson needs recall items')
  const sources = strs(j?.sources)

  if (errors.length) return { lesson: null, errors }
  return {
    lesson: {
      id: str(j.id), course, unit: str(j.unit), unitOrder: j.unitOrder, order: j.order, title: str(j.title), kind: j.kind, minutes,
      goal: str(j.goal), leaveOut: str(j.leaveOut), diagrams, steps, items, sources, verified: j.verified === true, file,
    },
    errors: [],
  }
}

/** Checks a diagram's SVG against the parts its lesson lists. Returns the problems found. */
export function checkDiagram(spec: DiagramSpec, svg: string): string[] {
  const inSvg = new Set([...svg.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]))
  const listed = new Set(spec.parts.map((p) => p.id))
  const out: string[] = []
  for (const id of listed) if (!inSvg.has(id)) out.push(`diagram ${spec.id}: part ${id} is not in the drawing`)
  for (const id of inSvg) if (!listed.has(id)) out.push(`diagram ${spec.id}: part ${id} is in the drawing but not listed`)
  if (inSvg.size > MAX_PARTS || listed.size > MAX_PARTS) out.push(`diagram ${spec.id}: more than ${MAX_PARTS} parts`)
  return out
}

/**
 * Checks a lesson against the drawings it uses: each exists and is valid SVG, matches the listed parts, every part
 * has a label, and each build step's groups cover every part and agree with the drawing's data-group numbers.
 */
export function checkLesson(lesson: Lesson, svgs: Map<string, string>): string[] {
  const out: string[] = []
  const docs = new Map<string, Document>()
  for (const d of lesson.diagrams) {
    const svg = svgs.get(d.id)
    if (!svg) { out.push(`diagram ${d.id}: course/diagrams/${d.id}.svg is missing`); continue }
    const clean = sanitizeSvg(svg)
    if (!clean) { out.push(`diagram ${d.id}: the drawing is not valid SVG`); continue }
    out.push(...checkDiagram(d, svg))
    const doc = new DOMParser().parseFromString(clean, 'image/svg+xml')
    docs.set(d.id, doc)
    const labels = new Set([...doc.querySelectorAll('[data-label]')].map((e) => e.getAttribute('data-label')))
    for (const p of d.parts) if (!labels.has(p.id)) out.push(`diagram ${d.id}: part ${p.id} has no label`)
  }
  lesson.steps.forEach((s, i) => {
    if (s.type !== 'build') return
    const doc = docs.get(s.diagram)
    const spec = lesson.diagrams.find((d) => d.id === s.diagram)
    if (!doc || !spec) return
    const grouped = new Set(s.groups.flatMap((g) => g.parts))
    for (const p of spec.parts) if (!grouped.has(p.id)) out.push(`step ${i + 1}: part ${p.id} is not in any build group`)
    s.groups.forEach((g, gi) => {
      const drawn = new Set([...doc.querySelectorAll(`[data-group="${gi + 1}"] [data-part], [data-group="${gi + 1}"][data-part]`)].map((e) => e.getAttribute('data-part')!))
      const listed = new Set(g.parts)
      const same = drawn.size === listed.size && [...listed].every((p) => drawn.has(p))
      if (!same) out.push(`step ${i + 1}: build group ${gi + 1} lists ${[...listed].join(', ') || 'nothing'} but the drawing's data-group ${gi + 1} has ${[...drawn].join(', ') || 'nothing'}`)
    })
  })
  return out
}
