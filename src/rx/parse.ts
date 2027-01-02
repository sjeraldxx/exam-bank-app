import { FREQUENCIES, UNITS } from './grade'
import type { DrugCard, RxCase, RxStep } from './types'

const str = (v: unknown) => typeof v === 'string' && v.trim() !== ''
const strs = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string')
const json = (text: string): { v?: any; err?: string } => { try { return { v: JSON.parse(text) } } catch (e) { return { err: `not valid JSON (${(e as Error).message})` } } }

function stepErrors(s: any, i: number): string[] {
  const e: string[] = []
  const at = `step ${i + 1}`
  if (!s || typeof s !== 'object') return [`${at}: not an object`]
  if (!str(s.prompt)) e.push(`${at}: prompt is missing`)
  if (!str(s.why)) e.push(`${at}: why is missing`)
  if (s.twist !== undefined && !str(s.twist)) e.push(`${at}: twist must be text`)
  if (s.drugs !== undefined && !strs(s.drugs)) e.push(`${at}: drugs must be a list of ids`)
  if (s.type === 'choose') {
    const ids = Array.isArray(s.options) ? s.options.map((o: any) => o?.id) : []
    if (ids.length < 2 || !s.options.every((o: any) => str(o?.id) && str(o?.text))) e.push(`${at}: needs at least 2 options with id and text`)
    if (new Set(ids).size !== ids.length) e.push(`${at}: option ids repeat`)
    if (!strs(s.answer) || !s.answer.length || s.answer.some((a: string) => !ids.includes(a))) e.push(`${at}: answer must list option ids`)
    if (s.whyNot !== undefined && (typeof s.whyNot !== 'object' || Object.keys(s.whyNot).some((k) => !ids.includes(k)))) e.push(`${at}: whyNot keys must be option ids`)
  } else if (s.type === 'dose') {
    if (!str(s.drug)) e.push(`${at}: drug is missing`)
    if (typeof s.min !== 'number' || typeof s.max !== 'number' || s.min <= 0 || s.min > s.max) e.push(`${at}: min and max must be numbers with 0 < min ≤ max`)
    if (!(UNITS as readonly string[]).includes(s.unit)) e.push(`${at}: unit must be one of ${UNITS.join(', ')}`)
    if (!strs(s.frequency) || !s.frequency.length || s.frequency.some((f: string) => !(FREQUENCIES as readonly string[]).includes(f))) e.push(`${at}: frequency must list labels from: ${FREQUENCIES.join(', ')}`)
    if (s.days !== null && !(Array.isArray(s.days) && s.days.length === 2 && s.days.every((d: unknown) => typeof d === 'number' && d > 0) && s.days[0] <= s.days[1])) e.push(`${at}: days must be [min, max] or null`)
  } else e.push(`${at}: type must be choose or dose`)
  return e
}

export function parseRxCase(text: string, path: string): { rxCase?: RxCase; errors: string[] } {
  const { v, err } = json(text)
  if (err) return { errors: [err] }
  const e: string[] = []
  for (const k of ['id', 'condition', 'system', 'setting', 'title', 'text']) if (!str(v?.[k])) e.push(`${k} is missing`)
  const p = v?.patient
  if (!p || !str(p.age) || (p.sex !== 'M' && p.sex !== 'F')) e.push('patient needs age and sex (M or F)')
  if (p?.weightKg !== undefined && !(typeof p.weightKg === 'number' && p.weightKg > 0)) e.push('patient weightKg must be a number')
  if (!Array.isArray(v?.steps) || !v.steps.length) e.push('steps are missing')
  else v.steps.forEach((s: any, i: number) => e.push(...stepErrors(s, i)))
  if (!Array.isArray(v?.lines) || !v.lines.every((l: any) => str(l?.line) && str(l?.text))) e.push('lines must be a list of {line, text}')
  if (!strs(v?.drugs)) e.push('drugs must be a list of ids')
  if (!strs(v?.sources) || !v.sources.length) e.push('sources are missing')
  if (e.length) return { errors: e }
  return { rxCase: { ...v, verified: v.verified === true, file: path } as RxCase, errors: [] }
}

/** Drug ids a case uses that have no card. */
export function checkRxCase(c: RxCase, drugIds: Set<string>): string[] {
  const used = new Set([...c.drugs, ...c.steps.flatMap((s: RxStep) => [...(s.drugs ?? []), ...(s.type === 'dose' ? [s.drug] : [])])])
  return [...used].filter((d) => !drugIds.has(d)).map((d) => `${c.id}: no drug card for "${d}"`)
}

export function parseDrug(text: string, path: string): { drug?: DrugCard; errors: string[] } {
  const { v, err } = json(text)
  if (err) return { errors: [err] }
  const e: string[] = []
  for (const k of ['id', 'name', 'class', 'moa', 'pregnancy']) if (!str(v?.[k])) e.push(`${k} is missing`)
  for (const k of ['indications', 'contraindications', 'sideEffects', 'forms', 'sources']) if (!strs(v?.[k]) || !v[k].length) e.push(`${k} must be a non-empty list`)
  for (const k of ['boxedWarning', 'lactation', 'renal', 'monitoring']) if (v?.[k] !== undefined && !str(v[k])) e.push(`${k} must be text`)
  if (v?.interactions !== undefined && !strs(v.interactions)) e.push('interactions must be a list')
  if (e.length) return { errors: e }
  return { drug: { ...v, file: path } as DrugCard, errors: [] }
}
