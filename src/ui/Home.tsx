import { useState } from 'preact/hooks'
import { localDate } from '../domain/config'
import type { Goal } from '../domain/types'
import { newId } from '../events/log'
import { goalKept } from '../stats/summary'
import { redoList } from '../stats/osce'
import { useApp } from './state'
import { greeting } from '../personal/greeting'

export function goalText(goal?: Goal): string {
  if (!goal) return 'No goal set'
  if (goal.kind === 'count') return `Goal: ${goal.n} questions`
  if (goal.kind === 'topics') return `Goal: cover ${goal.topics.join(', ')}`
  if (goal.kind === 'osce') return `Goal: ${goal.n} OSCE station${goal.n === 1 ? '' : 's'}`
  return 'Goal: clear every due review'
}

function CheckIn() {
  const { data, record, now } = useApp()
  const [step, setStep] = useState<'choose' | 'goal'>('choose')
  const [kind, setKind] = useState<Goal['kind']>('count')
  const [n, setN] = useState(40)
  const [topics, setTopics] = useState<string[]>([])
  const [stations, setStations] = useState(2)
  const allTopics = [...new Set(data!.bank.map((q) => q.topic))].sort()

  const save = (dayType: 'lockin' | 'light', goal?: Goal) =>
    record([{ kind: 'checkin', id: newId(), at: now().toISOString(), device: data!.settings.device, date: data!.today, dayType, ...(goal ? { goal } : {}) }])

  if (step === 'choose') {
    return (
      <section class="checkin" aria-labelledby="checkin-h">
        <h2 id="checkin-h">What kind of day is it?</h2>
        <div class="daychoice">
          <button class="day lockin" onClick={() => setStep('goal')}>
            <strong>Lock in</strong>
            <span>I have time. Hold me to a goal.</span>
          </button>
          <button class="day light" onClick={() => void save('light')}>
            <strong>Light day</strong>
            <span>No promises. Whatever I can manage counts.</span>
          </button>
        </div>
      </section>
    )
  }

  const goal: Goal = kind === 'count' ? { kind, n } : kind === 'topics' ? { kind, topics } : kind === 'osce' ? { kind, n: stations } : { kind: 'clearDue' }
  const valid = kind !== 'topics' || topics.length > 0
  return (
    <section class="checkin" aria-labelledby="goal-h">
      <h2 id="goal-h">Set today's goal</h2>
      <div class="seg" role="radiogroup" aria-label="Goal type">
        {([['count', 'Number of questions'], ['topics', 'Cover topics'], ['clearDue', 'Clear due reviews'], ['osce', 'OSCE stations']] as const).map(([k, label]) => (
          <label key={k} class={kind === k ? 'on' : ''}>
            <input type="radio" name="goalkind" checked={kind === k} onChange={() => setKind(k)} />
            {label}
          </label>
        ))}
      </div>
      {kind === 'count' && (
        <label class="field">
          How many questions?
          <input type="number" inputMode="numeric" min={1} max={500} value={n} onInput={(e) => setN(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
        </label>
      )}
      {kind === 'topics' && (
        <fieldset class="chips">
          <legend>Topics to cover today</legend>
          {allTopics.map((t) => (
            <label key={t} class={topics.includes(t) ? 'chip on' : 'chip'}>
              <input type="checkbox" checked={topics.includes(t)} onChange={() => setTopics(topics.includes(t) ? topics.filter((x) => x !== t) : [...topics, t])} />
              {t}
            </label>
          ))}
        </fieldset>
      )}
      {kind === 'clearDue' && <p class="muted">{data!.due.length} reviews are due right now.</p>}
      {kind === 'osce' && (
        <label class="field">
          How many OSCE stations?
          <input type="number" inputMode="numeric" min={1} max={20} value={stations} onInput={(e) => setStations(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
        </label>
      )}
      <div class="row">
        <button class="ghost" onClick={() => setStep('choose')}>Back</button>
        <button class="primary" disabled={!valid} onClick={() => void save('lockin', goal)}>Set today's goal</button>
      </div>
    </section>
  )
}

export function Home() {
  const { data, go, setSetupPreset, session, activeStation, setOpenStation, now } = useApp()
  const d = data!
  const done = d.events.filter((e) => e.kind === 'attempt' && localDate(new Date(e.at)) === d.today).length
  const c = d.todayCheckin
  const kept = c?.goal ? goalKept(c.goal, d.today, d.events, d.bank) : false
  const pct = c?.goal?.kind === 'count' ? Math.min(100, Math.round((done / c.goal.n) * 100)) : kept ? 100 : 0

  if (!d.bank.length) {
    return (
      <section class="empty">
        <h2>Your bank is empty</h2>
        <p>Add a CSV of questions, or connect GitHub so your questions come in on their own.</p>
        <div class="row">
          <button class="primary" onClick={() => go('import')}>Add questions</button>
          <button class="ghost" onClick={() => go('settings')}>Connect GitHub</button>
        </div>
      </section>
    )
  }

  const start = (preset: Parameters<typeof setSetupPreset>[0]) => {
    setSetupPreset(preset)
    go('setup')
  }

  return (
    <>
      <p class="hello">{greeting(d.name, now())}</p>
      {!c ? <CheckIn /> : (
        <section class={`today ${c.dayType}`} aria-label="Today">
          <p class="daytype">{c.dayType === 'lockin' ? 'Lock-in day' : 'Light day'}</p>
          <p class="goal">{c.dayType === 'lockin' ? goalText(c.goal) : 'No goal today'}</p>
          <p class="done">{done} answered today{kept ? ', goal met' : ''}</p>
          {c.dayType === 'lockin' && (
            <div class="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
          )}
        </section>
      )}
      {session && (
        <section class="resume">
          <p>You have a paused session ({session.state.answers.filter(Boolean).length} of {session.cfg.questions.length} answered).</p>
          <button class="primary" onClick={() => go('quiz')}>Resume session</button>
        </section>
      )}
      {activeStation && (
        <section class="resume">
          <p>You have an OSCE station in progress: {d.stations.find((s) => s.id === activeStation.stationId)?.title ?? 'station'}.</p>
          <button class="primary" onClick={() => { setOpenStation(activeStation.stationId); go('osce-station') }}>Resume station</button>
        </section>
      )}
      <section class="actions">
        <button class="action" disabled={!d.due.length} onClick={() => start({ kind: 'due' })}>
          <strong>Review due</strong><span>{d.due.length ? `${d.due.length} waiting` : 'Nothing due right now'}</span>
        </button>
        <button class="action" disabled={!d.weakTopics.size} onClick={() => start({ kind: 'weak' })}>
          <strong>Fix my weak spots</strong><span>{d.weakTopics.size ? [...d.weakTopics].slice(0, 3).join(', ') : 'No weak topics yet'}</span>
        </button>
        <button class="action" onClick={() => go('osce')}>
          <strong>Practice an OSCE station</strong><span>{(() => { const r = redoList(d.stations, d.events, now()).length; return r ? `${r} OSCE station${r === 1 ? '' : 's'} due for a redo` : d.stations.length ? `${d.stations.length} stations across the wards` : 'Stations arrive when you sync' })()}</span>
        </button>
        <button class="action main" onClick={() => start(null)}>
          <strong>Start a session</strong><span>{d.bank.length} questions in your bank</span>
        </button>
      </section>
    </>
  )
}
