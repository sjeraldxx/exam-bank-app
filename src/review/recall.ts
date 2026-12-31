import { localDate } from '../domain/config'
import type { Event, Question } from '../domain/types'

export interface RecallItem { q: Question; missedOn: string; times: number }

/** Questions answered wrong or guessed in [from, to] (local dates), most-missed first. */
export function recentMisses(bank: Question[], events: Event[], from: string, to: string): RecallItem[] {
  const byId = new Map(bank.map((q) => [q.id, q]))
  const hit = new Map<string, RecallItem>()
  for (const e of events) {
    if (e.kind !== 'attempt' || (e.correct && e.confidence !== 'guessed')) continue
    const d = localDate(new Date(e.at))
    if (d < from || d > to) continue
    const q = byId.get(e.qid)
    if (!q) continue
    const cur = hit.get(q.id)
    if (cur) { cur.times++; if (d > cur.missedOn) cur.missedOn = d }
    else hit.set(q.id, { q, missedOn: d, times: 1 })
  }
  return [...hit.values()].sort((a, b) => b.times - a.times || b.missedOn.localeCompare(a.missedOn))
}

/** First sentence of an explanation, for a compact sheet. */
export function firstSentence(text: string): string {
  const m = /^(.+?[.!?])(\s|$)/.exec(text.trim())
  return (m ? m[1] : text).trim()
}

/** The sheet as plain text, grouped by topic, for copying or pasting elsewhere. */
export function recallText(items: { q: Question }[], title: string): string {
  const byTopic = new Map<string, Question[]>()
  for (const { q } of items) byTopic.set(q.topic, [...(byTopic.get(q.topic) ?? []), q])
  const lines = [title, '']
  for (const [topic, qs] of [...byTopic].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(topic.toUpperCase())
    for (const q of qs) {
      lines.push(`• ${q.hook || firstSentence(q.explanation)}`)
      const ans = q.options[q.answer] ?? ''
      const vs = q.contrast && q.contrast.trim().toLowerCase() !== ans.trim().toLowerCase() ? ` (vs ${q.contrast})` : ''
      lines.push(`  Answer: ${ans}${vs}`)
    }
    lines.push('')
  }
  return lines.join('\n').trim() + '\n'
}
