import { localDate, THRESHOLDS } from '../domain/config'
import type { AttemptEvent, Event, Question, SubjectCode } from '../domain/types'

export type TopicStatus = 'not_started' | 'in_progress' | 'mastered' | 'weak'
export interface TopicInfo { status: TopicStatus; subject: SubjectCode; course: string; answered: number; total: number; recentAcc: number }

const DAY = 86400000
/** A guessed answer counts as a miss everywhere (spec: guessed = miss). */
export const solid = (a: AttemptEvent) => a.correct && a.confidence !== 'guessed'

export function topicStatuses(bank: Question[], events: Event[], now: Date): Map<string, TopicInfo> {
  const byQ = new Map(bank.map((q) => [q.id, q]))
  const topics = new Map<string, Question[]>()
  for (const q of bank) topics.set(q.topic, [...(topics.get(q.topic) ?? []), q])
  const attemptsByTopic = new Map<string, AttemptEvent[]>()
  for (const e of events) {
    if (e.kind !== 'attempt') continue
    const q = byQ.get(e.qid)
    if (!q) continue
    attemptsByTopic.set(q.topic, [...(attemptsByTopic.get(q.topic) ?? []), e])
  }
  const T = THRESHOLDS
  const out = new Map<string, TopicInfo>()
  for (const [topic, qs] of topics) {
    const atts = (attemptsByTopic.get(topic) ?? []).sort((a, b) => (a.at < b.at ? -1 : 1))
    const base = { subject: qs[0].subject, course: qs[0].course, total: qs.length }
    const answered = new Set(atts.map((a) => a.qid)).size
    if (!atts.length) {
      out.set(topic, { ...base, status: 'not_started', answered: 0, recentAcc: 0 })
      continue
    }
    const recent = atts.slice(-T.recentN)
    const recentAcc = recent.filter(solid).length / recent.length
    const windowStart = now.getTime() - T.weakWindowDays * DAY
    const recentMisses = atts.filter((a) => !solid(a) && new Date(a.at).getTime() >= windowStart).length
    const weak = (recent.length >= T.weakMinAttempts && recentAcc < T.weakAcc) || recentMisses >= T.weakMisses
    const correctDays = new Map<string, Set<string>>()
    for (const a of atts) if (solid(a)) {
      const s = correctDays.get(a.qid) ?? new Set<string>()
      s.add(localDate(new Date(a.at)))
      correctDays.set(a.qid, s)
    }
    const solidQs = qs.filter((q) => (correctDays.get(q.id)?.size ?? 0) >= T.masteredDays).length
    const mastered = solidQs / qs.length >= T.masteredShare && recentAcc >= T.masteredAcc
    const status: TopicStatus = weak ? 'weak' : mastered ? 'mastered' : 'in_progress'
    out.set(topic, { ...base, status, answered, recentAcc })
  }
  return out
}

export function confusionPairs(bank: Question[], events: Event[]): { a: string; b: string; count: number }[] {
  const byQ = new Map(bank.map((q) => [q.id, q]))
  const counts = new Map<string, number>()
  for (const e of events) {
    if (e.kind !== 'attempt') continue
    const q = byQ.get(e.qid)
    if (!q) continue
    const others = new Set<string>()
    if (!e.correct && q.contrast) others.add(q.contrast)
    if (e.confusedWith) others.add(e.confusedWith)
    for (const o of others) {
      if (o === q.topic) continue
      const key = [q.topic, o].sort().join('\u0000')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([k, count]) => {
      const [a, b] = k.split('\u0000')
      return { a, b, count }
    })
    .sort((x, y) => y.count - x.count || x.a.localeCompare(y.a))
}
