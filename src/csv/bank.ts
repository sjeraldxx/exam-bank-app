import Papa from 'papaparse'
import { BLOOMS, SUBJECT_CODES } from '../domain/config'
import { LETTERS, QUESTION_TYPES, type Bloom, type Letter, type Question, type QuestionType, type SubjectCode } from '../domain/types'

export const HEADER = [
  'id', 'subject', 'course', 'topic', 'bloom', 'stem', 'a', 'b', 'c', 'd', 'e', 'answer',
  'explanation', 'why_wrong', 'hook', 'contrast', 'source', 'verified', 'shuffle', 'type', 'media', 'case',
] as const
const REQUIRED = ['subject', 'topic', 'bloom', 'stem', 'a', 'b', 'c', 'd', 'answer', 'explanation']

export interface RowError { row: number; column?: string; message: string }
export interface ParseResult { questions: Question[]; errors: RowError[]; assignedIds: string[] }

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

export function makeId(subject: SubjectCode, taken: Set<string>, rand: () => number = Math.random): string {
  for (let attempt = 0; attempt < 1000; attempt++) {
    let s = ''
    for (let i = 0; i < 6; i++) s += ID_CHARS[Math.floor(((rand() + attempt * 0.137) % 1) * ID_CHARS.length)]
    const id = `${subject}-${s}`
    if (!taken.has(id)) return id
  }
  throw new Error('could not generate a unique id')
}

export function normalizeStem(stem: string): string {
  return stem.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

/** Same subject + stem → same id, so a CSV without ids keeps its ids even if it is never rewritten. */
export function stableId(subject: SubjectCode, stem: string, taken: Set<string>): string {
  for (let salt = 0; salt < 1000; salt++) {
    let h = fnv1a(`${subject}|${normalizeStem(stem)}|${salt}`)
    let s = ''
    for (let i = 0; i < 6; i++) {
      s += ID_CHARS[h % ID_CHARS.length]
      h = (Math.floor(h / ID_CHARS.length) ^ fnv1a(s)) >>> 0
    }
    const id = `${subject}-${s}`
    if (!taken.has(id)) return id
  }
  throw new Error('could not generate a unique id')
}

export function findDuplicates(bank: Question[], incoming: Question[]): { fresh: Question[]; duplicates: Question[] } {
  const ids = new Set(bank.map((q) => q.id))
  const stems = new Set(bank.map((q) => normalizeStem(q.stem)))
  const fresh: Question[] = []
  const duplicates: Question[] = []
  for (const q of incoming) {
    const key = normalizeStem(q.stem)
    if (ids.has(q.id) || stems.has(key)) duplicates.push(q)
    else {
      fresh.push(q)
      ids.add(q.id)
      stems.add(key)
    }
  }
  return { fresh, duplicates }
}

const flag = (v: string, dflt: boolean) => {
  const t = v.trim().toUpperCase()
  if (t === 'Y' || t === 'YES' || t === 'TRUE' || t === '1') return true
  if (t === 'N' || t === 'NO' || t === 'FALSE' || t === '0') return false
  return dflt
}

export function parseWhyWrong(s: string): Partial<Record<Letter, string>> {
  const out: Partial<Record<Letter, string>> = {}
  for (const part of s.split('|')) {
    const t = part.trim()
    // A range ("B–D:") or list ("B and C:", "C, D:") shares one reason.
    const g = t.match(/^([A-Ea-e](?:\s*(?:[–-]|to|and|&|,|\/)\s*[A-Ea-e])+)\s*:\s*([\s\S]*)$/)
    if (g) {
      const letters = g[1].match(/\b[A-Ea-e]\b/g)!.map((l) => l.toUpperCase())
      const range = /[–-]|TO/.test(g[1].toUpperCase()) && letters.length === 2
      const picked = range ? LETTERS.slice(LETTERS.indexOf(letters[0] as Letter), LETTERS.indexOf(letters[1] as Letter) + 1) : letters
      for (const l of picked) out[l as Letter] = g[2].trim()
      continue
    }
    const m = t.match(/^([A-Ea-e])\s*[:.)-]\s*([\s\S]*)$/)
    if (m) out[m[1].toUpperCase() as Letter] = m[2].trim()
  }
  return out
}
export function formatWhyWrong(w: Partial<Record<Letter, string>>): string {
  return LETTERS.filter((l) => w[l]).map((l) => `${l}: ${w[l]}`).join(' | ')
}

/** Parse raw text into normalized row objects (lower-case header keys, trimmed). */
export function readRows(text: string): { fields: string[]; rows: Record<string, string>[] } {
  const clean = text.replace(/^﻿/, '')
  const res = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(/^﻿/, '').trim().toLowerCase(),
  })
  const rows = res.data.filter((r) => Object.values(r).some((v) => (v ?? '').trim() !== ''))
  return { fields: res.meta.fields ?? [], rows }
}

export function parseBank(
  text: string,
  file: string,
  existingIds: Set<string>,
  rand: () => number = Math.random,
  stable = false,
): ParseResult {
  const { fields, rows } = readRows(text)
  const missing = REQUIRED.filter((c) => !fields.includes(c))
  if (missing.length) {
    return { questions: [], assignedIds: [], errors: [{ row: 0, message: `Missing column(s): ${missing.join(', ')}` }] }
  }
  const taken = new Set(existingIds)
  const questions: Question[] = []
  const errors: RowError[] = []
  const assignedIds: string[] = []
  rows.forEach((raw, i) => {
    const row = i + 2 // 1-based, header is row 1
    const g = (k: string) => (raw[k] ?? '').trim()
    const err = (column: string, message: string) => errors.push({ row, column, message })
    for (const c of REQUIRED) if (!g(c)) return err(c, `${c} is empty`)
    const subject = g('subject').toUpperCase() as SubjectCode
    if (!SUBJECT_CODES.includes(subject)) return err('subject', `Unknown subject "${g('subject')}"`)
    const bloom = g('bloom').toLowerCase() as Bloom
    if (!BLOOMS.includes(bloom)) return err('bloom', `Unknown Bloom level "${g('bloom')}"`)
    const options: Partial<Record<Letter, string>> = {}
    for (const l of LETTERS) if (g(l.toLowerCase())) options[l] = g(l.toLowerCase())
    const answer = g('answer').toUpperCase() as Letter
    if (!LETTERS.includes(answer) || !options[answer]) return err('answer', `Answer "${g('answer')}" is not one of the options`)
    const type = (g('type').toLowerCase() || 'mcq') as QuestionType
    if (!QUESTION_TYPES.includes(type)) return err('type', `Unknown question type "${g('type')}"`)
    const media = g('media').split('|').map((m) => m.trim()).filter(Boolean)
    const badMedia = media.find((m) => !/^media\/[^\s]+$/.test(m) || m.includes('..'))
    if (badMedia) return err('media', `Image path must start with media/ (got "${badMedia}")`)
    if (type === 'image_mcq' && !media.length) return err('media', 'Image questions need at least one image path')
    let id = g('id')
    if (id && taken.has(id) && questions.some((q) => q.id === id)) return err('id', `Duplicate id ${id} in file`)
    if (!id) {
      id = stable ? stableId(subject, g('stem'), taken) : makeId(subject, taken, rand)
      assignedIds.push(id)
    }
    taken.add(id)
    questions.push({
      id, subject, course: g('course'), topic: g('topic'), bloom, stem: g('stem'), options, answer,
      explanation: g('explanation'), whyWrong: parseWhyWrong(g('why_wrong')), hook: g('hook'),
      contrast: g('contrast'), source: g('source'), verified: flag(g('verified'), false),
      shuffle: flag(g('shuffle'), true), type, media, case: g('case'), row, file,
    })
  })
  return { questions, errors, assignedIds }
}

export function serializeBank(questions: Question[]): string {
  const data = questions.map((q) => [
    q.id, q.subject, q.course, q.topic, q.bloom, q.stem,
    q.options.A ?? '', q.options.B ?? '', q.options.C ?? '', q.options.D ?? '', q.options.E ?? '',
    q.answer, q.explanation, formatWhyWrong(q.whyWrong), q.hook, q.contrast, q.source,
    q.verified ? 'Y' : 'N', q.shuffle ? 'Y' : 'N', q.type, q.media.join('|'), q.case,
  ])
  return Papa.unparse({ fields: [...HEADER], data }, { newline: '\n' }) + '\n'
}

export function mergeQuestions(current: Question[], incoming: Question[]) {
  const byId = new Map(current.map((q) => [q.id, q]))
  let added = 0
  let updated = 0
  for (const q of incoming) {
    const prev = byId.get(q.id)
    if (!prev) added++
    else if (JSON.stringify({ ...prev, file: '' }) !== JSON.stringify({ ...q, file: '' })) updated++
    byId.set(q.id, q)
  }
  return { merged: [...byId.values()], added, updated }
}
