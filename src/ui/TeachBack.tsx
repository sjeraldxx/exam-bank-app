import { useState } from 'preact/hooks'
import { copyText, teachBackPrompt } from '../claude/prompts'
import type { Question } from '../domain/types'
import { newId } from '../events/log'
import { useApp } from './state'

/** Write the idea in your own words; save it, then optionally have Claude check it. */
export function TeachBack({ q, device }: { q: Question; device: string }) {
  const { record, now } = useApp()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const save = async () => {
    if (!text.trim()) return
    await record([{ kind: 'teachback', id: newId(), at: now().toISOString(), device, qid: q.id, text: text.trim() }])
    setSaved(true)
  }
  const check = async () => {
    setNote((await copyText(teachBackPrompt(q, text.trim()))) ? 'Copied. Paste it into a chat with Claude.' : 'Copying is blocked here. Select your explanation and copy it.')
  }
  if (!open) return <button class="ghost small" onClick={() => setOpen(true)}>Teach it back</button>
  return (
    <div class="teachback">
      <label class="field">
        Explain it in your own words, as if teaching a classmate
        <textarea rows={3} value={text} disabled={saved} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </label>
      <div class="row">
        {!saved && <button class="primary small" disabled={!text.trim()} onClick={() => void save()}>Save explanation</button>}
        {saved && <button class="ghost small" onClick={() => void check()}>Check with Claude</button>}
      </div>
      {saved && <p class="muted small" role="status">Saved. You'll find it with this question in the Bank.</p>}
      {note && <p class="muted small">{note}</p>}
    </div>
  )
}
