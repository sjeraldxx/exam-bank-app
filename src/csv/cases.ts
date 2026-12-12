import { readRows, type RowError } from './bank'

export interface Case { id: string; title: string; text: string; media: string[]; file: string }
export interface Credit { file: string; title: string; author: string; license: string; licenseUrl: string; sourceUrl: string; retrieved: string }

/** Licenses an image may carry (spec: CC0, public domain, CC BY, CC BY-SA). */
export const ALLOWED_LICENSES = /^(CC0|public domain|PD|CC BY( \d\.\d)?|CC BY-SA( \d\.\d)?)$/i

const splitMedia = (s: string) => s.split('|').map((m) => m.trim()).filter(Boolean)

export function parseCases(text: string, file: string): { cases: Case[]; errors: RowError[] } {
  const { fields, rows } = readRows(text)
  const errors: RowError[] = []
  for (const c of ['case', 'title', 'text']) if (!fields.includes(c)) return { cases: [], errors: [{ row: 0, message: `Missing column: ${c}` }] }
  const cases: Case[] = []
  const seen = new Set<string>()
  rows.forEach((r, i) => {
    const row = i + 2
    const id = (r.case ?? '').trim()
    if (!id) return errors.push({ row, column: 'case', message: 'case id is empty' })
    if (!(r.text ?? '').trim()) return errors.push({ row, column: 'text', message: 'case text is empty' })
    if (seen.has(id)) return errors.push({ row, column: 'case', message: `Duplicate case id ${id}` })
    seen.add(id)
    cases.push({ id, title: (r.title ?? '').trim(), text: (r.text ?? '').trim(), media: splitMedia(r.media ?? ''), file })
  })
  return { cases, errors }
}

export function parseCredits(text: string): { credits: Map<string, Credit>; errors: RowError[] } {
  const { fields, rows } = readRows(text)
  const errors: RowError[] = []
  const credits = new Map<string, Credit>()
  for (const c of ['file', 'author', 'license']) if (!fields.includes(c)) return { credits, errors: [{ row: 0, message: `Missing column: ${c}` }] }
  rows.forEach((r, i) => {
    const row = i + 2
    const g = (k: string) => (r[k] ?? '').trim()
    if (!g('file')) return errors.push({ row, column: 'file', message: 'file is empty' })
    if (!ALLOWED_LICENSES.test(g('license'))) return errors.push({ row, column: 'license', message: `License "${g('license')}" is not an open license this bank accepts` })
    credits.set(g('file'), {
      file: g('file'), title: g('title'), author: g('author') || 'Unknown', license: g('license'),
      licenseUrl: g('license_url'), sourceUrl: g('source_url'), retrieved: g('retrieved'),
    })
  })
  return { credits, errors }
}
