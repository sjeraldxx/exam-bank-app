import type { Event } from '../domain/types'
import { recallSchedule } from '../course/progress'
import type { CardState } from '../srs/scheduler'
import { rxKey, type ChooseStep, type DoseStep, type RxCase } from './types'

/** Units the dose form offers. */
export const UNITS = ['mg', 'g', 'mcg', 'mL', 'units', 'IU', 'tablet', 'capsule', 'drops', 'puffs', 'sachet'] as const

export const FREQUENCIES = ['once (single dose)', 'once daily', 'BID', 'TID', 'QID', 'every 4 hours', 'every 6 hours', 'every 8 hours', 'every 12 hours', 'once weekly', 'every 4 weeks', 'as needed'] as const

/** "1,000" → 1000, "0,5" → 0.5 (a lone comma before 1–2 digits is a decimal comma), junk → null. */
export function parseAmount(s: string): number | null {
  let t = s.trim().replace(/\s+/g, '')
  if (!t) return null
  t = /^\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '')
  return /^\d*\.?\d+$/.test(t) ? Number(t) : null
}

const MASS: Record<string, number> = { mcg: 0.001, mg: 1, g: 1000 }
const norm = (u: string) => u.trim().toLowerCase().replace('µg', 'mcg').replace(/^ug$/, 'mcg')
/** The amount in the step's unit, converting between mcg, mg and g; null when the units don't convert. */
function inUnit(amount: number, from: string, to: string): number | null {
  const f = norm(from), t = norm(to)
  if (f === t) return amount
  if (f in MASS && t in MASS) return (amount * MASS[f]) / MASS[t]
  return null
}

export function gradeChoose(step: ChooseStep, picked: string[]): boolean {
  const want = new Set(step.answer)
  return picked.length === want.size && picked.every((p) => want.has(p))
}

export interface DoseInput { amount: string; unit: string; frequency: string; days: string }
export function gradeDose(step: DoseStep, a: DoseInput) {
  const n = parseAmount(a.amount)
  const v = n === null ? null : inUnit(n, a.unit, step.unit)
  const dose = v !== null && v >= step.min - 1e-9 && v <= step.max + 1e-9
  const frequency = step.frequency.includes(a.frequency)
  const d = parseAmount(a.days)
  const duration = step.days === null ? true : d !== null && d >= step.days[0] && d <= step.days[1]
  return { ok: dose && frequency && duration, parts: { dose, frequency, duration } }
}

export const caseRating = (misses: number): 'good' | 'hard' | 'again' => (misses === 0 ? 'good' : misses === 1 ? 'hard' : 'again')

/** Scheduling state of the rx cases you have done (recall events keyed rx/<caseId>). */
export function rxSchedule(events: Event[]): Map<string, CardState> {
  return new Map([...recallSchedule(events)].filter(([k]) => k.startsWith('rx/')))
}

/** Cases due now, oldest due first, then cases never done (in the given order). */
export function dueRx(schedule: Map<string, CardState>, now: Date, cases: RxCase[]): RxCase[] {
  const done = cases.filter((c) => schedule.has(rxKey(c.id)))
  const due = done.filter((c) => schedule.get(rxKey(c.id))!.due <= now).sort((x, y) => schedule.get(rxKey(x.id))!.due.getTime() - schedule.get(rxKey(y.id))!.due.getTime())
  return [...due, ...cases.filter((c) => !schedule.has(rxKey(c.id)))]
}

/** A Fisher-Yates shuffle, so the right option is not always in the same place. */
export function shuffled<T>(xs: T[], rand: () => number = Math.random): T[] {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
