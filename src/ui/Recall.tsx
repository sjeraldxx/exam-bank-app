import { useMemo, useState } from 'preact/hooks'
import { addDays } from '../domain/config'
import type { Question } from '../domain/types'
import { copyText } from '../claude/prompts'
import { firstSentence, recallText, recentMisses } from '../review/recall'
import { Icon } from './Icon'
import { useApp } from './state'

const RANGES = [['today', 'Today', 0], ['week', 'Last 7 days', 6], ['month', 'Last 30 days', 29]] as const
type RangeKey = (typeof RANGES)[number][0]

export function Recall() {
  const { data, go, recallSet, setRecallSet } = useApp()
  const d = data!
  const [range, setRange] = useState<RangeKey>('week')
  const [msg, setMsg] = useState<string | null>(null)

  const { title, items } = useMemo(() => {
    if (recallSet) {
      const byId = new Map(d.bank.map((q) => [q.id, q]))
      return { title: recallSet.title, items: recallSet.qids.map((id) => byId.get(id)).filter(Boolean).map((q) => ({ q: q as Question, times: 1 })) }
    }
    const back = RANGES.find(([k]) => k === range)![2]
    const label = RANGES.find(([k]) => k === range)![1]
    return { title: `Recall sheet: ${label.toLowerCase()}`, items: recentMisses(d.bank, d.events, addDays(d.today, -back), d.today) }
  }, [recallSet, range, d.events, d.bank])

  const byTopic = new Map<string, { q: Question; times: number }[]>()
  for (const it of items) byTopic.set(it.q.topic, [...(byTopic.get(it.q.topic) ?? []), it])
  const topics = [...byTopic].sort((a, b) => a[0].localeCompare(b[0]))

  const copy = async () => setMsg((await copyText(recallText(items, title))) ? 'Copied.' : 'Copying is blocked here; use Print instead.')

  return (
    <section class="recall">
      <div class="pagehead noprint">
        <button class="iconbtn" aria-label="Back" onClick={() => { setRecallSet(null); go(recallSet ? 'home' : 'progress') }}><Icon name="back" /></button>
        <h2>Recall sheet</h2>
      </div>
      {!recallSet && (
        <fieldset class="seg wide noprint">
          <legend class="sr">Which misses</legend>
          <div class="seg-track">
            {RANGES.map(([k, l]) => (
              <label key={k} class={range === k ? 'on' : ''}>
                <input type="radio" name="recallrange" checked={range === k} onChange={() => setRange(k)} aria-label={l} />{l}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <h3 class="recall-title">{title}</h3>
      {items.length === 0 ? <p class="muted">No missed or guessed questions here. Nothing to recall.</p> : (
        <>
          <p class="muted noprint">{items.length} question{items.length === 1 ? '' : 's'} you missed or guessed, by topic. Read it tonight, then again tomorrow morning.</p>
          <div class="row noprint">
            <button class="btn primary small" onClick={() => { setRecallSet({ title, qids: items.map((x) => x.q.id) }); go('listen') }}><Icon name="headphones" size={18} />Listen</button>
            <button class="btn ghost small" onClick={() => void copy()}><Icon name="copy" size={18} />Copy</button>
            <button class="btn ghost small" onClick={() => window.print()}><Icon name="sheet" size={18} />Print</button>
          </div>
          {msg && <p class="muted noprint" role="status">{msg}</p>}
          <div class="recall-sheet">
            {topics.map(([topic, list]) => (
              <section key={topic} class="recall-topic">
                <h4>{topic}</h4>
                <ul class="recall-list">
                  {list.map(({ q, times }) => (
                    <li key={q.id}>
                      <p class="recall-hook">{q.hook || firstSentence(q.explanation)}{times > 1 && <span class="badge">missed {times}×</span>}</p>
                      <p class="recall-ans"><strong>{q.options[q.answer]}</strong>{q.contrast && q.contrast.trim().toLowerCase() !== q.options[q.answer]?.trim().toLowerCase() && <span class="muted"> · not to be confused with {q.contrast}</span>}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
