import { dayPlan, pickNew } from '../stats/plan'
import { readiness } from '../stats/readiness'
import { selectQuestions } from '../session/select'
import { startSession } from '../session/engine'
import type { AppCtx } from './state'

/** Questions per round of today's plan; the rest come in the next round. */
export const PLAN_ROUND = 50

/** Due reviews first, then today's remaining new questions (weaker subjects favored), in one round. */
export function startPlanRound(app: AppCtx): boolean {
  const d = app.data!
  const t = app.now()
  const plan = dayPlan(d.bank, d.events, d.due, d.today)
  if (!plan) return false
  const ctx = { schedule: d.schedule, weakTopics: d.weakTopics, now: t, rand: app.rand, hasMedia: (p: string) => d.media.has(p), caseMedia: (id: string) => d.cases.get(id)?.media ?? [] }
  const due = selectQuestions(d.bank, { kind: 'due' }, PLAN_ROUND, ctx)
  const newLeft = Math.max(0, plan.newTarget - plan.newDone)
  const fresh = pickNew(d.bank.filter((q) => q.media.every((m) => d.media.has(m))), d.events, readiness(d.bank, d.events, t), Math.min(newLeft, PLAN_ROUND - due.length), app.rand)
  const questions = [...due, ...fresh]
  if (!questions.length) return false
  const cfg = { questions, mode: 'tutor' as const, fixed: false, secondsPerItem: d.settings.examSeconds, device: d.settings.device, dueIds: new Set(d.due), label: "Today's plan" }
  app.setSession({ cfg, state: startSession(cfg, app.rand, Date.now()), practice: false })
  app.go('quiz')
  return true
}
