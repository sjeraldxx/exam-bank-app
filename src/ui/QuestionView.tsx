import { useState } from 'preact/hooks'
import { LETTERS, type Question } from '../domain/types'
import { SUBJECTS } from '../domain/config'
import { newId } from '../events/log'
import { Icon } from './Icon'
import { MediaImage } from './MediaImage'
import { useApp } from './state'
import { TeachBack } from './TeachBack'
import type { TeachbackEvent } from '../domain/types'
import { localDate } from '../domain/config'
import { ClaudeButtons, LawBadge } from './ReviewTools'
import { NotesLink } from './NotesLink'

export function QuestionView({ q, onBack }: { q: Question; onBack: () => void }) {
  const { data, record, now } = useApp()
  const [flagging, setFlagging] = useState(false)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const device = data!.settings.device
  const caseInfo = q.case ? data!.cases.get(q.case) : undefined

  const verify = async (verified: boolean) => {
    await record([{ kind: 'verify', id: newId(), at: now().toISOString(), device, qid: q.id, verified }])
    setMsg(verified ? 'Marked as checked.' : 'Marked as unchecked.')
  }
  const flag = async () => {
    await record([{ kind: 'flag', id: newId(), at: now().toISOString(), device, qid: q.id, note: note.trim() || 'No details' }])
    setFlagging(false); setNote(''); setMsg('Problem reported. It will sync to your bank.')
  }

  return (
    <section class="qview">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back to the list" onClick={onBack}><Icon name="back" /></button>
        <h2>{q.topic}</h2>
      </div>
      <p class="meta">{SUBJECTS[q.subject]?.name ?? q.subject} · {q.course || 'No course'} · {q.bloom}{!q.verified && <span class="badge">Unchecked</span>}</p>
      {caseInfo && <details class="case" open><summary>{caseInfo.title || 'Case'}</summary><p>{caseInfo.text}</p></details>}
      {q.media.map((m) => <MediaImage key={m} path={m} />)}
      <p class="stem">{q.stem}</p>
      <ul class="qview-opts">
        {LETTERS.filter((l) => q.options[l]).map((l) => (
          <li key={l} class={l === q.answer ? 'right' : ''}>
            <span class="key">{l}.</span><span>{q.options[l]}</span>
            {l === q.answer && <Icon name="check" label="Answer" />}
          </li>
        ))}
      </ul>
      <div class="feedback">
        <p class="explain">{q.explanation}</p>
        {q.hook && <p class="hook">{q.hook}</p>}
        <LawBadge q={q} />
        <ClaudeButtons q={q} />
        <NotesLink key={q.id} q={q} />
        {(() => {
          const mine = data!.events.filter((e): e is TeachbackEvent => e.kind === 'teachback' && e.qid === q.id)
          return mine.length > 0 && (
            <div class="teachbacks">
              <h4>Your explanations</h4>
              <ul>{mine.sort((a, b) => b.at.localeCompare(a.at)).map((t) => <li key={t.id}><span class="muted small">{localDate(new Date(t.at))}</span> {t.text}</li>)}</ul>
            </div>
          )
        })()}
        <TeachBack key={'tb-' + q.id} q={q} device={data!.settings.device} />
      </div>
      <div class="row">
        {q.verified
          ? <button class="btn ghost" onClick={() => void verify(false)}>Mark as unchecked</button>
          : <button class="btn primary" onClick={() => void verify(true)}><Icon name="check" size={18} />Mark as checked</button>}
        <button class="btn ghost" onClick={() => setFlagging(!flagging)}><Icon name="flag" size={18} />Flag a problem</button>
      </div>
      {flagging && (
        <div class="report card">
          <label class="field">
            What's wrong with this question?
            <textarea rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
          </label>
          <button class="btn primary small" onClick={() => void flag()}>Send</button>
        </div>
      )}
      {msg && <p class="muted" role="status">{msg}</p>}
    </section>
  )
}
