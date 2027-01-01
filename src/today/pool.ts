import type { Question } from '../domain/types'
import { coverageBank, nextCoverage } from '../stats/examCoverage'
import type { Data } from '../ui/state'

/** The questions new questions are drawn from: the next exam's coverage (or the whole bank), without case sets or missing images. */
export function newPool(d: Data): Question[] {
  return coverageBank(d.bank, nextCoverage(d.events, d.today)?.coverage).filter((q) => !q.case && q.media.every((m) => d.media.has(m)))
}
