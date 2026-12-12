import { useEffect, useRef, useState } from 'preact/hooks'
import type { OsceEvent, Station } from '../domain/types'
import { REVEALABLE } from '../domain/types'
import { claudePrompt, claudeScoreEvent } from '../osce/claude'
import { ask, finishStation, itemResults, lockEncounter, pauseStation, remaining, resumeStation, selfTick, setWriteup, startStation } from '../osce/engine'
import { MediaImage } from './MediaImage'
import { SECTION_LABEL, TYPE_LABEL, WARD_LABEL } from './osceLabels'
import { useApp } from './state'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function ClaudePractice({ station }: { station: Station }) {
  const { record, now, data } = useApp()
  const [copied, setCopied] = useState<string | null>(null)
  const [score, setScore] = useState('')
  const [missed, setMissed] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const copy = async () => {
    const text = claudePrompt(station)
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Copied. Open a new Claude chat, paste it, and play the station. Type "end" when you finish to get graded.')
    } catch {
      setCopied(text)
    }
  }
  const save = async () => {
    const pct = Number(score)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return
    await record([claudeScoreEvent(station, pct / 100, missed, now().toISOString(), data!.settings.device)])
    setSaved(true)
  }
  const critical = station.items.filter((i) => i.critical)
  return (
    <div class="card">
      <h3>Practice with Claude</h3>
      <p class="muted">For a more realistic patient and a detailed debrief, play this station in a Claude chat. It's included in your plan; nothing extra to pay.</p>
      <button class="ghost" onClick={() => void copy()}>Practice with Claude</button>
      {copied && <p class="muted" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{copied}</p>}
      {copied && !saved && (
        <div class="claude-score">
          <label class="field">
            Claude's score (%)
            <input type="number" inputMode="numeric" min={0} max={100} value={score} onInput={(e) => setScore((e.target as HTMLInputElement).value)} />
          </label>
          <fieldset class="chips">
            <legend>Critical items Claude said you missed</legend>
            {critical.map((i) => (
              <label key={i.id} class={missed.includes(i.id) ? 'chip on' : 'chip'}>
                <input type="checkbox" checked={missed.includes(i.id)} onChange={() => setMissed(missed.includes(i.id) ? missed.filter((x) => x !== i.id) : [...missed, i.id])} />
                {i.label}
              </label>
            ))}
          </fieldset>
          <button class="primary" disabled={score === ''} onClick={() => void save()}>Record Claude score</button>
        </div>
      )}
      {saved && <p class="good">Recorded in your OSCE progress.</p>}
    </div>
  )
}

export function OsceStation() {
  const { data, openStation, activeStation, setActiveStation, record, go, now } = useApp()
  const d = data!
  const station = d.stations.find((s) => s.id === openStation)
  const [tick, setTick] = useState(Date.now())
  const [input, setInput] = useState('')
  const [showModel, setShowModel] = useState(false)
  const [global, setGlobal] = useState(0)
  const [result, setResult] = useState<OsceEvent | null>(null)
  const logEnd = useRef<HTMLDivElement>(null)

  const active = activeStation && station && activeStation.stationId === station.id ? activeStation.state : null
  const update = (state: NonNullable<typeof active>) => setActiveStation({ stationId: station!.id, state })

  useEffect(() => {
    if (!active || active.stage !== 'encounter') return
    const t = setInterval(() => setTick(Date.now()), 500)
    return () => clearInterval(t)
  }, [active?.stage])
  useEffect(() => {
    if (active && station && active.stage === 'encounter' && remaining(active, station, tick) <= 0) update(lockEncounter(active))
  }, [tick])
  useEffect(() => logEnd.current?.scrollIntoView?.({ block: 'end' }), [active?.log.length])
  // Coming back to a paused station restarts its clock where it stopped.
  useEffect(() => {
    if (active?.pausedAt) update(resumeStation(active, Date.now()))
  }, [openStation])

  if (!station) {
    return (
      <section>
        <p class="notice">This station isn't on this device anymore.</p>
        <button class="ghost" onClick={() => go('osce')}>Back to stations</button>
      </section>
    )
  }

  // Results
  if (result) {
    const items = result.items
    const crit = station.items.filter((i) => result.criticalMissed.includes(i.id))
    return (
      <section class="osce results">
        <h2>{station.title}</h2>
        <p class="score"><strong>{Math.round(result.score * 100)}%</strong> <span>of checklist items</span></p>
        <p class={crit.length ? 'notice' : 'good'}>Critical items missed: {crit.length ? crit.map((i) => i.label).join('; ') : 'none'}</p>
        <ul class="checklist" aria-label="Checklist">
          {station.items.map((i) => (
            <li key={i.id} class={items[i.id]}>
              <span class="mark" aria-hidden="true">{items[i.id] === 'missed' ? '✗' : '✓'}</span>
              <span>{i.label}{i.critical && <em> (critical)</em>}</span>
            </li>
          ))}
        </ul>
        {station.teaching && <div class="card"><h3>Teaching point</h3><p>{station.teaching}</p></div>}
        <ClaudePractice station={station} />
        <div class="row"><button class="primary" onClick={() => { setResult(null); go('osce') }}>Done</button></div>
      </section>
    )
  }

  // Brief
  if (!active) {
    return (
      <section class="osce brief">
        <p class="muted">{WARD_LABEL[station.ward]}, {TYPE_LABEL[station.type].toLowerCase()}, {station.minutes} minutes{station.verified ? '' : ' (unchecked)'}</p>
        <h2>{station.title}</h2>
        <div class="card"><h3>Your task</h3><p>{station.brief}</p></div>
        {station.media.map((m) => <MediaImage key={m} path={m} />)}
        <div class="row">
          <button class="primary" onClick={() => update(startStation(station, Date.now(), 'app'))}>Start station</button>
          <button class="ghost" onClick={() => update(startStation(station, Date.now(), 'self'))}>Self-check only</button>
          <button class="ghost" onClick={() => go('osce')}>Back</button>
        </div>
        <ClaudePractice station={station} />
      </section>
    )
  }

  const left = remaining(active, station, tick)
  const revealedItems = station.items.filter((i) => active.revealed.includes(i.id))

  // Encounter
  if (active.stage === 'encounter') {
    const send = (e: Event) => {
      e.preventDefault()
      if (!input.trim()) return
      update(ask(active, station, input, Date.now()).state)
      setInput('')
    }
    return (
      <section class="osce encounter">
        <div class="quizbar">
          <p class="count">{station.patient.name}, {station.patient.age}{station.patient.demeanor ? `, ${station.patient.demeanor}` : ''}</p>
          <p class={left <= 60 ? 'timer low' : 'timer'} aria-live="polite">{mmss(left)}</p>
        </div>
        <div class="chat" aria-live="polite">
          {active.log.map((l, i) => {
            const item = l.itemId ? station.items.find((x) => x.id === l.itemId) : undefined
            return (
              <div key={i} class={`bubble ${l.who}`}>
                <p>{l.text}</p>
                {item?.media.map((m) => <MediaImage key={m} path={m} />)}
              </div>
            )
          })}
          <div ref={logEnd} />
        </div>
        <form class="ask" onSubmit={send}>
          <label class="sr" for="osce-input">Your question or action</label>
          <input id="osce-input" autocomplete="off" placeholder="Ask the patient, examine, or order a test…" value={input} onInput={(e) => setInput((e.target as HTMLInputElement).value)} />
          <button class="primary" type="submit">Send</button>
        </form>
        <details class="revealed">
          <summary>Covered so far ({revealedItems.length})</summary>
          <ul aria-label="Revealed">{revealedItems.map((i) => <li key={i.id}>{i.label}</li>)}</ul>
        </details>
        <div class="row end">
          <button class="ghost" onClick={() => { update(pauseStation(active, Date.now())); go('home') }}>Pause</button>
          <button class="primary" onClick={() => update(lockEncounter(active))}>Finish encounter</button>
        </div>
      </section>
    )
  }

  // Write-up (also the whole station in self-check mode)
  const results = itemResults(active, station)
  const toCheck = station.items.filter((i) => active.mode === 'self' || !REVEALABLE.includes(i.section) || results[i.id] !== 'auto')
  const finish = async () => {
    const ev = finishStation(active, station, global || 3, now().toISOString(), d.settings.device)
    await record([ev])
    setActiveStation(null)
    setShowModel(false)
    setGlobal(0)
    setResult(ev)
  }
  return (
    <section class="osce writeup">
      <h2>{station.title}</h2>
      {active.mode === 'self' && <div class="card"><h3>Your task</h3><p>{station.brief}</p><p class="muted">Write what you would ask, examine and do, then check yourself against the list.</p></div>}
      <label class="field">
        Assessment (diagnosis and differentials)
        <textarea rows={3} value={active.writeup.assessment} onInput={(e) => update(setWriteup(active, { assessment: (e.target as HTMLTextAreaElement).value }))} />
      </label>
      <label class="field">
        {active.mode === 'self' ? 'History, exam and plan' : 'Plan'}
        <textarea rows={active.mode === 'self' ? 8 : 4} value={active.writeup.plan} onInput={(e) => update(setWriteup(active, { plan: (e.target as HTMLTextAreaElement).value }))} />
      </label>
      {!showModel ? (
        <div class="row"><button class="primary" onClick={() => setShowModel(true)}>Show model answer</button></div>
      ) : (
        <>
          <div class="card model">
            <h3>Model answer</h3>
            <p><strong>Assessment</strong></p>
            <ul>{station.expected.assessment.map((a) => <li key={a}>{a}</li>)}</ul>
            <p><strong>Plan</strong></p>
            <ul>{station.expected.plan.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
          <fieldset class="checks">
            <legend>Tick what you covered</legend>
            {toCheck.map((i) => (
              <label key={i.id} class="check">
                <input type="checkbox" checked={!!active.selfTicks[i.id]} onChange={(e) => update(selfTick(active, i.id, (e.target as HTMLInputElement).checked))} />
                <span><small>{SECTION_LABEL[i.section]}</small> {i.label}{i.critical ? ' (critical)' : ''}</span>
              </label>
            ))}
          </fieldset>
          <fieldset class="seg">
            <legend>Overall, how did you do? (1 = poor, 5 = excellent)</legend>
            {[1, 2, 3, 4, 5].map((g) => (
              <label key={g} class={global === g ? 'on' : ''}>
                <input type="radio" name="global" checked={global === g} onChange={() => setGlobal(g)} aria-label={String(g)} />
                {g}
              </label>
            ))}
          </fieldset>
          <div class="row"><button class="primary" onClick={() => void finish()}>Finish station</button></div>
        </>
      )}
    </section>
  )
}
