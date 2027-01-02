import { useState } from 'preact/hooks'
import { newId } from '../events/log'
import { useApp } from './state'

/** "Report a problem" for one question: records a flag event that Claude checks next time you work together. */
export function ReportProblem({ qid, device, withVerify }: { qid: string; device: string; withVerify?: boolean }) {
  const { record, now, data } = useApp()
  const verified = !!data?.bank.find((x) => x.id === qid)?.verified
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [sent, setSent] = useState(false)
  const send = async () => {
    await record([{ kind: 'flag', id: newId(), at: now().toISOString(), device, qid, note: note.trim() || 'No details' }])
    setOpen(false)
    setNote('')
    setSent(true)
  }
  return (
    <div class="report-wrap">
      {withVerify && <button class="ghost small" onClick={() => void record([{ kind: 'verify', id: newId(), at: now().toISOString(), device, qid, verified: !verified }])}>{verified ? 'Mark as unchecked' : 'Mark as checked'}</button>}
      <button class="ghost small report-toggle" onClick={() => { setOpen(!open); setSent(false) }}>Report a problem</button>
      {open && (
        <div class="report">
          <label class="field">
            What's wrong with this question?
            <textarea rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
          </label>
          <button class="primary small" onClick={() => void send()}>Send report</button>
        </div>
      )}
      {sent && <p class="muted small" role="status">Report sent. It shows in the Bank under My reports, and gets fixed next time we work.</p>}
    </div>
  )
}
