import { useState } from 'preact/hooks'
import { MISS_REASONS, type Letter, type MissReason, type Question } from '../domain/types'
import { copyText, explainPrompt, moreLikePrompt } from '../claude/prompts'
import { newId } from '../events/log'
import { missTags, REASON_LABEL, tagKey } from '../stats/calibration'
import { checkedMonth, isLawQuestion, lawStatus, monthLabel } from '../stats/laws'
import { Icon } from './Icon'
import { useApp } from './state'

/** "Ask Claude why" and "More like this": copy a ready prompt to paste into a Claude chat. */
export function ClaudeButtons({ q, chosen }: { q: Question; chosen?: Letter | null }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [fallback, setFallback] = useState<string | null>(null)
  const copy = async (text: string, what: string) => {
    if (await copyText(text)) { setMsg(`${what} copied. Paste it into a chat with Claude.`); setFallback(null) }
    else { setMsg('Copying is blocked here. Select the text below and copy it.'); setFallback(text) }
  }
  return (
    <div class="claude-tools">
      <button class="ghost small" onClick={() => void copy(explainPrompt(q, chosen), 'Question')}><Icon name="sparkle" size={16} />Ask Claude why</button>
      <button class="ghost small" onClick={() => void copy(moreLikePrompt(q), 'Request')}><Icon name="copy" size={16} />More like this</button>
      {msg && <p class="muted small-note" role="status">{msg}</p>}
      {fallback && <textarea class="fallback" rows={6} readOnly value={fallback} aria-label="Prompt to copy" />}
    </div>
  )
}

/** One-tap tag for why a question was missed; the latest tap wins. */
export function MissReasonChips({ sessionId, qid }: { sessionId: string; qid: string }) {
  const { data, record, now } = useApp()
  const current = missTags(data!.events).get(tagKey(sessionId, qid))?.reason
  const tag = (reason: MissReason) =>
    record([{ kind: 'misstag', id: newId(), at: now().toISOString(), device: data!.settings.device, sessionId, qid, reason }])
  return (
    <div class="miss-reasons" role="group" aria-label="Why did you miss it?">
      <span class="muted small-note">Why did you miss it?</span>
      <div class="chips">
        {MISS_REASONS.map((r) => (
          <button key={r} class={current === r ? 'chip on' : 'chip'} aria-pressed={current === r} onClick={() => void tag(r)}>{REASON_LABEL[r]}</button>
        ))}
      </div>
    </div>
  )
}

/** For questions on Philippine laws: when the facts were last checked. */
export function LawBadge({ q }: { q: Question }) {
  const { data } = useApp()
  if (!isLawQuestion(q)) return null
  const status = lawStatus(q, data!.today)
  const m = checkedMonth(q)
  if (status === 'fresh') return <p class="law-badge fresh">Law facts checked {monthLabel(m!)}</p>
  if (status === 'stale') return <p class="law-badge stale">Law facts last checked {monthLabel(m!)}. Laws and DOH rules change, so confirm with a current source.</p>
  return <p class="law-badge undated">Law question with no check date. Confirm it against a current source.</p>
}
