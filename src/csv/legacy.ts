import { SUBJECTS } from '../domain/config'
import { LETTERS, type Bloom, type Letter, type Question, type SubjectCode } from '../domain/types'
import { readRows, stableId, type ParseResult, type RowError } from './bank'

export type LegacyKind = 'plexus-csv' | 'plexus-json' | 'black-json' | 'v1' | 'unknown'
export interface LegacyDefaults { subject: SubjectCode; bloom: Bloom; course?: string }

export const NO_EXPLANATION = 'No explanation in the original item — add one when you verify it.'

const BLACK_SUBJECTS: Record<string, SubjectCode> = {
  physio: 'PHYSIO', path: 'PATH', biochem: 'BIOCHEM', anat: 'ANAT', micro: 'MICRO', obgyn: 'OB',
  peds: 'PEDIA', preven: 'PCM', pharma: 'PHARMA', med: 'IM', surg: 'SURG', legal: 'LEGMED',
}

export function detectKind(text: string): LegacyKind {
  const t = text.replace(/^﻿/, '').trimStart()
  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t)
      if (!Array.isArray(j.questions)) return 'unknown'
      if (Array.isArray(j.courses) || j.questions.some((q: any) => 'courseId' in q)) return 'plexus-json'
      if (j.questions.some((q: any) => 'subjectId' in q)) return 'black-json'
      return 'unknown'
    } catch {
      return 'unknown'
    }
  }
  const header = t.split(/\r?\n/, 1)[0].toLowerCase()
  if (/(^|,)stem(,|$)/.test(header) && /(^|,)answer(,|$)/.test(header)) return 'v1'
  if (/(^|,)question(,|$)/.test(header) && /(^|,)option_a(,|$)/.test(header)) return 'plexus-csv'
  return 'unknown'
}

interface Raw { stem: string; options: string[]; correct: string | number; rationale: string; topic: string; course: string; subject: SubjectCode }

function resolveAnswer(correct: string | number, options: string[]): Letter | null {
  if (typeof correct === 'number') return LETTERS[correct] ?? null
  const c = correct.trim()
  if (/^[A-Ea-e]$/.test(c)) return c.toUpperCase() as Letter
  if (/^[1-5]$/.test(c)) return LETTERS[Number(c) - 1]
  const idx = options.findIndex((o) => o.trim().toLowerCase() === c.toLowerCase())
  return idx >= 0 ? LETTERS[idx] : null
}

function build(raws: Raw[], defaults: LegacyDefaults, file: string): ParseResult {
  const taken = new Set<string>()
  const questions: Question[] = []
  const errors: RowError[] = []
  const assignedIds: string[] = []
  raws.forEach((r, i) => {
    const row = i + 2
    const opts = r.options.map((o) => (o ?? '').trim()).filter(Boolean).slice(0, 5)
    if (!r.stem.trim()) return errors.push({ row, column: 'question', message: 'question is empty' })
    if (opts.length < 4) return errors.push({ row, column: 'options', message: 'needs at least 4 options' })
    const answer = resolveAnswer(r.correct, opts)
    if (!answer || !opts[LETTERS.indexOf(answer)]) return errors.push({ row, column: 'correct', message: `Can't tell which option "${r.correct}" means` })
    const options: Partial<Record<Letter, string>> = {}
    opts.forEach((o, k) => (options[LETTERS[k]] = o))
    const id = stableId(r.subject, r.stem, taken)
    taken.add(id)
    assignedIds.push(id)
    questions.push({
      id, subject: r.subject, course: r.course, topic: r.topic || SUBJECTS[r.subject].name, bloom: defaults.bloom,
      stem: r.stem.trim(), options, answer, explanation: r.rationale.trim() || NO_EXPLANATION, whyWrong: {},
      hook: '', contrast: '', source: 'Imported', verified: false, shuffle: true, type: 'mcq', media: [], case: '', row, file,
    })
  })
  return { questions, errors, assignedIds }
}

export function convertLegacy(text: string, kind: LegacyKind, defaults: LegacyDefaults, file: string): ParseResult {
  const course = defaults.course ?? ''
  if (kind === 'plexus-csv') {
    const { rows } = readRows(text)
    return build(rows.map((r) => ({
      stem: r.question ?? '', options: [r.option_a, r.option_b, r.option_c, r.option_d, r.option_e ?? ''],
      correct: r.correct ?? '', rationale: r.rationale ?? '', topic: (r.coverage ?? '').trim(), course, subject: defaults.subject,
    })), defaults, file)
  }
  const j = JSON.parse(text.replace(/^﻿/, ''))
  if (kind === 'plexus-json') {
    const courses = new Map<string, string>((j.courses ?? []).map((c: any) => [c.id, c.name ?? c.code ?? '']))
    return build(j.questions.filter((q: any) => !q.sample).map((q: any) => ({
      stem: q.stem ?? '', options: q.options ?? [], correct: q.correctIndex, rationale: q.rationale ?? '',
      topic: (q.coverage ?? '').trim(), course: courses.get(q.courseId) || course, subject: defaults.subject,
    })), defaults, file)
  }
  if (kind === 'black-json') {
    return build(j.questions.map((q: any) => ({
      stem: q.stem ?? '', options: q.options ?? [], correct: q.correctIndex, rationale: q.rationale ?? '',
      topic: '', course, subject: BLACK_SUBJECTS[q.subjectId] ?? defaults.subject,
    })), defaults, file)
  }
  return { questions: [], assignedIds: [], errors: [{ row: 0, message: 'Not a file this app recognizes' }] }
}
