import { useMemo, useState } from 'preact/hooks'
import { findDuplicates, HEADER, parseBank, type ParseResult } from '../csv/bank'
import { convertLegacy, detectKind, type LegacyKind } from '../csv/legacy'
import { BLOOMS, SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { Bloom, SubjectCode } from '../domain/types'
import { importToRepo } from '../sync/sync'
import { useApp } from './state'
import { cleanPasted } from '../csv/paste'

const KIND_LABEL: Record<LegacyKind, string> = {
  v1: 'Exam Bank CSV.',
  'plexus-csv': 'This is the old Plexus format. Pick the subject these questions belong to.',
  'plexus-json': 'This is a Plexus transfer file. Pick the subject these questions belong to.',
  'black-json': 'This is a Black transfer file. Subjects come from the file; the one below is used only when a question has none.',
  unknown: "This file isn't in a format the app knows. Use the Exam Bank CSV template.",
}

const readText = (f: File): Promise<string> =>
  typeof f.text === 'function'
    ? f.text()
    : new Promise((res, rej) => {
        const r = new FileReader()
        r.onload = () => res(String(r.result))
        r.onerror = () => rej(r.error)
        r.readAsText(f)
      })

function download(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function Import() {
  const { data, github, refresh, go, store } = useApp()
  const [file, setFile] = useState<{ name: string; text: string } | null>(null)
  const [pasted, setPasted] = useState('')
  const [subject, setSubject] = useState<SubjectCode | ''>('')
  const [bloom, setBloom] = useState<Bloom>('remember')
  const [course, setCourse] = useState('')
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const kind = file ? detectKind(file.text) : null
  const needsSubject = kind === 'plexus-csv' || kind === 'plexus-json'
  const parsed = useMemo(() => {
    if (!file || !kind || kind === 'unknown') return null
    const existing = new Set(data!.bank.map((q) => q.id))
    let r: ParseResult
    if (kind === 'v1') r = parseBank(file.text, 'pending', existing, Math.random, true)
    else {
      const subj = subject || (kind === 'black-json' ? 'IM' : '')
      if (!subj) return null
      r = convertLegacy(file.text, kind, { subject: subj, bloom, course: course.trim() || undefined }, 'pending')
    }
    const { fresh, duplicates } = findDuplicates(data!.bank, r.questions)
    return { result: { ...r, questions: fresh }, duplicates: duplicates.length }
  }, [file, kind, subject, bloom, course, data])
  const result = parsed?.result ?? null

  const pick = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    setStatus(null)
    if (!f) return setFile(null)
    setFile({ name: f.name, text: await readText(f) })
  }

  const add = async () => {
    if (!result || !file) return
    const gh = github()
    if (!gh) return setStatus({ kind: 'error', text: 'Connect GitHub in Settings first, so these questions are saved where both your devices can get them.' })
    setBusy(true)
    try {
      const path = await importToRepo(store, gh, file.name, result)
      await refresh()
      setStatus({ kind: 'ok', text: `Added ${result.questions.length} questions to ${path}.` })
      setFile(null)
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section class="import">
      <h2>Add questions</h2>
      <div class="card">
        <h3>From a file</h3>
        <label class="field">
          Choose a file (.csv or .json)
          <input type="file" accept=".csv,.json,text/csv,application/json" onChange={(e) => void pick(e)} />
        </label>
        <label class="field">
          Or paste CSV (for example, questions Claude wrote from your notes)
          <textarea rows={5} value={pasted} onInput={(e) => setPasted((e.target as HTMLTextAreaElement).value)} placeholder="id,subject,course,topic,…" />
        </label>
        <div class="row">
          <button class="ghost" disabled={!pasted.trim()} onClick={() => setFile({ name: `pasted-${new Date().toISOString().slice(0, 10)}.csv`, text: cleanPasted(pasted) })}>Check pasted questions</button>
        </div>
        {file && kind && <p class={kind === 'unknown' ? 'notice' : 'muted'}>{KIND_LABEL[kind]}</p>}
        {file && kind && kind !== 'v1' && kind !== 'unknown' && (
          <div class="row">
            <label class="field">
              Subject
              <select value={subject} onChange={(e) => setSubject((e.target as HTMLSelectElement).value as SubjectCode)}>
                <option value="">{needsSubject ? 'Choose…' : 'Medicine (default)'}</option>
                {SUBJECT_CODES.map((c) => <option key={c} value={c}>{SUBJECTS[c].name}</option>)}
              </select>
            </label>
            <label class="field">
              Thinking level
              <select value={bloom} onChange={(e) => setBloom((e.target as HTMLSelectElement).value as Bloom)}>
                {BLOOMS.map((b) => <option key={b} value={b}>{b[0].toUpperCase() + b.slice(1)}</option>)}
              </select>
            </label>
            <label class="field">
              Course (optional)
              <input value={course} onInput={(e) => setCourse((e.target as HTMLInputElement).value)} />
            </label>
          </div>
        )}
        {result && (
          <>
            <p><strong>{result.questions.length} questions ready, {result.errors.length} problems</strong></p>
            {parsed!.duplicates > 0 && <p class="muted">{parsed!.duplicates} already in your bank — they'll be skipped.</p>}
            {result.errors.length > 0 && (
              <ul class="errors">
                {result.errors.slice(0, 20).map((e, i) => <li key={i}>{e.row ? `Row ${e.row}` : 'File'}{e.column ? ` (${e.column})` : ''}: {e.message}</li>)}
              </ul>
            )}
            {result.questions.length > 0 && (
              <table class="preview">
                <thead><tr><th>Question</th><th>Topic</th><th>Answer</th></tr></thead>
                <tbody>
                  {result.questions.slice(0, 8).map((q) => (
                    <tr key={q.id}><td>{q.stem.length > 90 ? q.stem.slice(0, 90) + '…' : q.stem}</td><td>{q.topic}</td><td>{q.options[q.answer]}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <div class="row">
              <button class="primary" disabled={busy || !result.questions.length} onClick={() => void add()}>
                {busy ? 'Adding…' : `Add ${result.questions.length} to my bank`}
              </button>
            </div>
          </>
        )}
        {status && <p class={status.kind === 'error' ? 'notice' : 'good'}>{status.text}</p>}
        {status?.kind === 'ok' && <button class="ghost" onClick={() => go('home')}>Start studying</button>}
      </div>

      <div class="card">
        <h3>Ask Claude</h3>
        <p>In a chat with Claude, say something like “add 30 PLE-style questions on renal physiology to my exam bank.” Claude writes them in this app's format and saves them to your GitHub; they show up here on the next sync.</p>
      </div>

      <div class="card">
        <h3>The file format</h3>
        <p>One question per row. Required: <code>subject</code>, <code>topic</code>, <code>bloom</code>, <code>stem</code>, options <code>a</code>–<code>d</code>, <code>answer</code>, <code>explanation</code>. Leave <code>id</code> blank on new questions.</p>
        <button class="ghost" onClick={() => download('exam-bank-template.csv', HEADER.join(',') + '\n')}>Download blank template</button>
      </div>
    </section>
  )
}
