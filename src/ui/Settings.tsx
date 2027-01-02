import { useState } from 'preact/hooks'
import { serializeBank } from '../csv/bank'
import { fromJsonl, newId, restorable, toJsonl, validEvent } from '../events/log'
import { useApp } from './state'

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function Settings() {
  const { data, saveSettings, syncNow, syncing, record, now, store } = useApp()
  const s = data!.settings
  const [token, setToken] = useState(s.token ?? '')
  const [device, setDevice] = useState(s.device)
  const [owner, setOwner] = useState(s.owner)
  const [repo, setRepo] = useState(s.repo)
  const [seconds, setSeconds] = useState(s.examSeconds)
  const [name, setName] = useState(data!.name ?? '')
  const [nameEdited, setNameEdited] = useState(false)
  const [size, setSize] = useState(s.defaultSessionSize ?? 20)
  const [studyMsg, setStudyMsg] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null)
  const restore = async (e: Event) => {
    const input = e.target as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    if (!f) return
    try {
      const text = typeof f.text === 'function' ? await f.text() : await new Response(f).text()
      const incoming = fromJsonl(text).filter(validEvent)
      if (!incoming.length) return setRestoreMsg("That file has no study records. Pick a history file downloaded from this app.")
      setRestoreMsg('Syncing first, so records already online are not uploaded again…')
      await syncNow()
      const add = restorable(await store.getEvents(), incoming)
      if (add.length) await record(add)
      setRestoreMsg(add.length ? `Added ${add.length} study record${add.length === 1 ? '' : 's'}. They sync on the next sync.` : 'Nothing to add: this device already has every record in that file.')
    } catch (err) {
      setRestoreMsg(`Couldn't restore that file: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const save = async () => {
    await saveSettings({ token: token.trim() || undefined, device: device.trim() || 'device', owner: owner.trim(), repo: repo.trim(), examSeconds: Math.max(10, seconds) })
    setMsg('Saved. Syncing…')
    const err = await syncNow()
    setMsg(err ?? 'Saved and synced.')
  }
  const saveStudy = async () => {
    if (nameEdited && name.trim() !== (data!.name ?? '')) {
      await record([{ kind: 'profile', id: newId(), at: now().toISOString(), device: s.device, name: name.trim() }])
    }
    await saveSettings({ examSeconds: Math.max(10, seconds), defaultSessionSize: Math.min(100, Math.max(5, size)) })
    setNameEdited(false)
    setStudyMsg('Saved.')
  }
  const doSync = async () => {
    setMsg('Syncing…')
    setMsg((await syncNow()) ?? 'Synced.')
  }

  const appUrl = typeof location !== 'undefined' ? location.origin + location.pathname : 'https://sjeraldxx.github.io/exam-bank-app/'
  return (
    <section class="settings settings-grid">
      <div class="card">
        <h3>You & study</h3>
        <label class="field">
          Your name
          <input value={name} maxLength={40} autocomplete="given-name" placeholder="Used to greet you" onInput={(e) => { setName((e.target as HTMLInputElement).value); setNameEdited(true) }} />
        </label>
        <label class="field">
          Questions per session
          <input type="number" inputMode="numeric" min={5} max={100} value={size} onInput={(e) => setSize(Number((e.target as HTMLInputElement).value) || 20)} />
        </label>
        <label class="field">
          Exam mode: seconds per question
          <input type="number" inputMode="numeric" min={10} max={600} value={seconds} onInput={(e) => setSeconds(Number((e.target as HTMLInputElement).value) || 60)} />
        </label>
        <div class="row">
          <button class="btn primary" onClick={() => void saveStudy()}>Save study settings</button>
          {studyMsg && <span class="muted">{studyMsg}</span>}
        </div>
      </div>

      <div class="card">
        <h3>Sync</h3>
        <p class={!s.token || s.lastSyncError ? 'notice' : 'muted'}>
          {!s.token ? 'Not synced — add your GitHub token' : s.lastSyncError ? s.lastSyncError : s.lastSync ? `Last synced ${new Date(s.lastSync).toLocaleString()}` : 'Not synced yet'}
        </p>
        {s.fileProblems && s.fileProblems.length > 0 && (
          <div class="notice">
            <p style={{ marginTop: 0 }}><strong>Some rows in your question files couldn't be read.</strong> Fix them on GitHub (or ask Claude to); the rest of your bank is fine.</p>
            <ul class="errors">{s.fileProblems.slice(0, 15).map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        )}
        <label class="field">
          GitHub token
          <input type="password" autocomplete="off" value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value)} placeholder="github_pat_…" />
        </label>
        <details>
          <summary>How to get a token (one time, about 2 minutes)</summary>
          <ol class="steps">
            <li>On github.com, open Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.</li>
            <li>Name it “Exam Bank”, set expiration to 1 year.</li>
            <li>Repository access: Only select repositories → <code>{repo}</code>.</li>
            <li>Permissions → Repository permissions → Contents: Read and write. Generate, copy, paste it above, and save. Use the same token on your iPhone and iPad.</li>
          </ol>
        </details>
        <label class="field">
          Device name
          <input value={device} onInput={(e) => setDevice((e.target as HTMLInputElement).value)} />
        </label>
        <p class="muted">Give each device a different name, like “iphone” and “ipad”.</p>
        <details>
          <summary>Repository</summary>
          <label class="field">Owner<input value={owner} onInput={(e) => setOwner((e.target as HTMLInputElement).value)} /></label>
          <label class="field">Data repository<input value={repo} onInput={(e) => setRepo((e.target as HTMLInputElement).value)} /></label>
        </details>
        <div class="row">
          <button class="primary" onClick={() => void save()}>Save</button>
          <button class="ghost" disabled={syncing || !s.token} onClick={() => void doSync()}>{syncing ? 'Syncing…' : 'Sync now'}</button>
        </div>
        {msg && <p class="muted">{msg}</p>}
      </div>

      <div class="card">
        <h3>Daily reminder</h3>
        <p>Your iPhone can open the app at a set time every day:</p>
        <ol class="steps">
          <li>Open the Shortcuts app → Automation → New Automation → Time of Day.</li>
          <li>Pick your study time, choose Daily, and Run Immediately.</li>
          <li>Add the action “Open URLs” with <code>{appUrl}</code>.</li>
        </ol>
        <p class="muted">The app also shows today's goal and what's left every time you open it.</p>
      </div>

      <div class="card">
        <h3>Your data</h3>
        <p class="muted">{data!.bank.length} questions and {data!.events.length} study records on this device.</p>
        <div class="row">
          <button class="ghost" onClick={() => download('exam-bank-questions.csv', serializeBank(data!.bank), 'text/csv')}>Download questions</button>
          <button class="ghost" onClick={() => download('exam-bank-history.jsonl', toJsonl(data!.events), 'application/json')}>Download history</button>
        </div>
        <label class="field">
          Restore history from a backup
          <input type="file" accept=".jsonl,.json,application/json,text/plain" onChange={(e) => void restore(e)} />
        </label>
        <p class="muted">Adds records from a downloaded history file that this device doesn't have. Nothing is removed. Your token is never in the file.</p>
        {restoreMsg && <p class="notice" role="status">{restoreMsg}</p>}
      </div>
    </section>
  )
}
