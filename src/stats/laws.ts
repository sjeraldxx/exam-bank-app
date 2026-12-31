import type { Question } from '../domain/types'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const LAW = /\b(R\.?\s?A\.?|P\.?\s?D\.?|E\.?\s?O\.?|A\.?\s?O\.?)\s?(No\.?\s?)?\d{2,5}\b|\bRepublic Act\b|\bPresidential Decree\b|\bExecutive Order\b|\bAdministrative Order\b/
const CHECKED = /checked\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{4})/i

/** Questions on Philippine laws and issuances, whose facts can change. */
export const isLawQuestion = (q: Question) => LAW.test(`${q.stem} ${q.source} ${q.explanation}`)

/** Month the law facts were last checked (from "checked Dec 2026" in the source), as YYYY-MM. */
export function checkedMonth(q: Question): string | null {
  const m = CHECKED.exec(q.source)
  if (!m) return null
  return `${m[2]}-${String(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1).padStart(2, '0')}`
}

/** After this many months a law fact is worth re-checking. */
export const STALE_MONTHS = 6

export type LawStatus = 'fresh' | 'stale' | 'undated'
export function lawStatus(q: Question, today: string): LawStatus {
  const m = checkedMonth(q)
  if (!m) return 'undated'
  const [y, mo] = m.split('-').map(Number)
  const [ty, tm] = today.split('-').map(Number)
  return (ty - y) * 12 + (tm - mo) >= STALE_MONTHS ? 'stale' : 'fresh'
}

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${FULL[m - 1]} ${y}`
}

export interface LawReport { total: number; fresh: Question[]; stale: Question[]; undated: Question[] }
export function lawReport(bank: Question[], today: string): LawReport {
  const r: LawReport = { total: 0, fresh: [], stale: [], undated: [] }
  for (const q of bank) {
    if (!isLawQuestion(q)) continue
    r.total++
    r[lawStatus(q, today)].push(q)
  }
  return r
}

/** Text to paste into Claude so it re-checks the listed law questions against current sources. */
export function recheckPrompt(qs: Question[], max = 40): string {
  const list = qs.slice(0, max)
  return [
    'Please re-check these Philippine law questions from my Exam Bank against current official sources (laws, IRRs, DOH and PRC issuances).',
    'For each one, tell me whether the keyed answer and explanation are still correct, and give the corrected text if anything changed. Then say which ones I can mark "checked" with this month\'s date.',
    '',
    ...list.map((q, i) => `${i + 1}. [${q.id}] ${q.stem}\n   Keyed answer: ${q.options[q.answer]}\n   Source: ${q.source || 'none given'}`),
    ...(qs.length > max ? ['', `(${qs.length - max} more not listed; I will send them next.)`] : []),
  ].join('\n')
}
