import { useState } from 'preact/hooks'
import { addDays, parseLocalDate, SUBJECT_CODES, SUBJECTS } from '../domain/config'
import { summarize, weakSpotExport, type Period } from '../stats/summary'
import type { TopicInfo } from '../stats/coverage'
import { osceSummary, redoList } from '../stats/osce'
import { WARDS } from '../domain/types'
import { WARD_LABEL } from './osceLabels'
import { useApp } from './state'
import { WeeklyReport } from './WeeklyReport'
import { Icon } from './Icon'
import { streak } from '../personal/streak'
import { useEffect, useMemo } from 'preact/hooks'
import { noteTags } from '../notes/marks'
import { projection, readiness, SUBJECT_FLOOR, type SubjectState } from '../stats/readiness'
import { coverageProgress, nextCoverage } from '../stats/examCoverage'
import { calibration, REASON_ADVICE, REASON_LABEL, reasonSummary } from '../stats/calibration'
import { MISS_REASONS } from '../domain/types'

const CONF_LABEL = { sure: 'Sure', unsure: 'Unsure', guessed: 'Guessed' } as const

function HowYouMiss() {
  const { data, now, go, setSetupPreset, setRecallSet } = useApp()
  const d = data!
  const rows = calibration(d.events, now())
  const reasons = reasonSummary(d.events, now())
  const sure = rows[0]
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
  return (
    <section class="card how-miss" aria-labelledby="miss-h">
      <h3 id="miss-h">How you miss</h3>
      <ul class="conf-rows">
        {rows.map((r) => (
          <li key={r.confidence}><span>{CONF_LABEL[r.confidence]}</span><span class="muted">{r.total} answers</span><strong>{pct(r.correct, r.total)} right</strong></li>
        ))}
      </ul>
      {sure.total >= 10 && sure.correct / sure.total < 0.85 && (
        <p class="notice">When you feel sure you are right only {pct(sure.correct, sure.total)} of the time. Slow down on questions that feel easy.</p>
      )}
      <p><strong>{d.overconfident.length}</strong> question{d.overconfident.length === 1 ? '' : 's'} you got wrong while sure.</p>
      <div class="row" style={{ marginTop: 0 }}>
        {d.overconfident.length > 0 && <button class="btn primary small" onClick={() => { setSetupPreset({ kind: 'overconfident' }); go('setup') }}>Review sure-but-wrong</button>}
        <button class="btn ghost small" onClick={() => { setRecallSet(null); go('recall') }}><Icon name="sheet" size={16} />Recall sheet</button>
      </div>
      <h4>Why you missed (last 30 days)</h4>
      {reasons.total === 0 ? <p class="muted">Tag a missed question with a reason ("Didn't know it", "Misread"…) and the pattern shows up here.</p> : (
        <>
          <ul class="reason-rows">
            {MISS_REASONS.map((r) => (
              <li key={r}>
                <span>{REASON_LABEL[r]}</span>
                <span class="rr-bar" aria-hidden="true"><i style={{ width: `${(reasons.counts[r] / reasons.total) * 100}%` }} /></span>
                <strong>{reasons.counts[r]}</strong>
              </li>
            ))}
          </ul>
          {reasons.top && <p class="muted">{REASON_ADVICE[reasons.top]}</p>}
        </>
      )}
    </section>
  )
}

const STATE_LABEL: Record<SubjectState, string> = { no_data: 'No data', early: 'Early estimate', below_floor: 'Below 50%', at_risk: 'At risk', ok: 'On track', strong: 'Strong' }

function ExamCoverage() {
  const { data, now, go } = useApp()
  const d = data!
  const c = nextCoverage(d.events, d.today)
  if (!c) return null
  const p = coverageProgress(d.bank, d.events, c.coverage, now())
  return (
    <section class="card exam-cov" aria-label={`${c.label} coverage`}>
      <h3>{c.label} · {c.daysLeft === 0 ? 'today' : `in ${c.daysLeft} day${c.daysLeft === 1 ? '' : 's'}`}</h3>
      <p>{p.seen} of {p.total} questions seen{p.answered ? <> · {Math.round((p.correct / p.answered) * 100)}% correct lately</> : null}</p>
      <span class="rr-bar" aria-hidden="true"><i style={{ width: `${p.total ? Math.round((p.seen / p.total) * 100) : 0}%` }} /></span>
      <button class="btn ghost small" onClick={() => go('plan')}>Edit what it covers</button>
    </section>
  )
}

function Readiness() {
  const { data, now, go, setNotesSubject, store } = useApp()
  const d = data!
  const r = useMemo(() => readiness(d.bank, d.events, now()), [d.events, d.bank])
  const p = projection(r)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  // Notes tagged per subject (counting notes still in the repo), to link weak subjects to reading.
  const [notesPerSubject, setNotesPerSubject] = useState<Map<string, number>>(new Map())
  useEffect(() => {
    void store.getNotesIndex().then((idx) => {
      const live = new Set(idx.map((n) => n.sha))
      const m = new Map<string, number>()
      for (const [sha, s] of noteTags(d.events)) if (live.has(sha)) m.set(s, (m.get(s) ?? 0) + 1)
      setNotesPerSubject(m)
    })
  }, [d.events])
  return (
    <section class="card readiness" aria-labelledby="ready-h">
      <h3 id="ready-h">Board readiness</h3>
      {p ? (
        <p class={p.passes ? 'verdict-line pass' : 'verdict-line fail'}>
          <strong>{p.passes ? 'On track to pass' : 'Not passing yet'}</strong> · projected general average {pct(p.average)}
          {p.belowFloor.length > 0 && <> · under 50%: {p.belowFloor.map((s) => SUBJECTS[s].name).join(', ')}</>}
        </p>
      ) : <p class="muted">Answer some questions in every subject to get a projected board result.</p>}
      <ul class="ready-rows">
        {r.map((x) => (
          <li key={x.subject} class={`rs-${x.state}`}>
            <span class="rr-name"><strong>{SUBJECTS[x.subject].name}</strong><small>{STATE_LABEL[x.state]} · {pct(x.coverage)} of questions seen{notesPerSubject.get(x.subject) ? <> · <button class="linkbtn inline" onClick={() => { setNotesSubject(x.subject); go('notes') }}>{notesPerSubject.get(x.subject)} note{notesPerSubject.get(x.subject) === 1 ? '' : 's'}</button></> : null}</small></span>
            <span class="rr-bar" aria-hidden="true"><i style={{ width: pct(x.estimate) }} /><b style={{ left: pct(SUBJECT_FLOOR) }} /><b class="pass" style={{ left: '75%' }} /></span>
            <span class="rr-pct">{x.evidence ? pct(x.estimate) : '—'}</span>
          </li>
        ))}
      </ul>
      <p class="muted small-note">Estimates use your last 90 days of answers, with mock blocks counted double. They start at 50% and firm up as you answer more. Lines mark the 50% subject floor and the 75% average.</p>
      <div class="row">
        <button class="btn primary small" onClick={() => go('mock')}>Take a mock board</button>
        <button class="btn ghost small" onClick={() => go('plan')}>Exam dates and plan</button>
      </div>
    </section>
  )
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const STATUS_LABEL: Record<TopicInfo['status'], string> = { not_started: 'Not started', in_progress: 'In progress', mastered: 'Mastered', weak: 'Weak' }

export function rangeLabel(period: Period, from: string, to: string): string {
  const f = parseLocalDate(from)
  const t = parseLocalDate(to)
  if (period === 'week') return `${MONTHS[f.getMonth()]} ${f.getDate()} – ${MONTHS[t.getMonth()]} ${t.getDate()}`
  if (period === 'month') return `${FULL[f.getMonth()]} ${f.getFullYear()}`
  return String(f.getFullYear())
}

function shift(period: Period, anchor: string, dir: number): string {
  if (period === 'week') return addDays(anchor, 7 * dir)
  const d = parseLocalDate(anchor)
  if (period === 'month') d.setMonth(d.getMonth() + dir, 1)
  else d.setFullYear(d.getFullYear() + dir, 0, 1)
  return addDays(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, 0)
}

export function Progress() {
  const { data, setSetupPreset, go, setOpenStation, now } = useApp()
  const d = data!
  const [period, setPeriod] = useState<Period>('week')
  const [anchor, setAnchor] = useState(d.today)
  const [groupBy, setGroupBy] = useState<'subject' | 'course'>('subject')
  const [copied, setCopied] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const st = streak(d.events, d.today)
  const s = summarize(d.events, period, anchor, d.bank)

  // Bars: days for week/month, months for year.
  const bars = period === 'year'
    ? MONTHS.map((m, i) => {
        const days = s.days.filter((x) => parseLocalDate(x.date).getMonth() === i)
        return { key: m, label: m, done: days.reduce((a, x) => a + x.done, 0), target: days.reduce((a, x) => a + (x.goal?.kind === 'count' ? x.goal.n : 0), 0), cls: '' }
      })
    : s.days.map((x) => ({
        key: x.date, label: String(parseLocalDate(x.date).getDate()), done: x.done,
        target: x.goal?.kind === 'count' ? x.goal.n : 0,
        cls: x.dayType === 'light' ? 'light' : x.dayType === 'lockin' && x.kept === false && x.date < d.today ? 'missed-goal' : '',
      }))
  const max = Math.max(1, ...bars.map((b) => Math.max(b.done, b.target)))

  const groups = new Map<string, [string, TopicInfo][]>()
  for (const entry of [...d.statuses].sort((a, b) => a[0].localeCompare(b[0]))) {
    const key = groupBy === 'subject' ? SUBJECTS[entry[1].subject].name : entry[1].course || 'No course'
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  const orderedGroups = groupBy === 'subject'
    ? SUBJECT_CODES.map((c) => SUBJECTS[c].name).filter((n) => groups.has(n))
    : [...groups.keys()].sort()
  const counts = { mastered: 0, weak: 0, in_progress: 0, not_started: 0 }
  for (const [, t] of d.statuses) counts[t.status]++
  const weak = [...d.statuses].filter(([, t]) => t.status === 'weak')

  const copy = async () => {
    const text = weakSpotExport(d.statuses, d.pairs)
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Copied. Paste it into a chat with Claude.')
    } catch {
      setCopied(text)
    }
  }

  return (
    <section class="progress">
      <h2>Progress</h2>
      <WeeklyReport />
      <div class="prog-top">
      <div class="prog-stats">
      <div class="seg tabs" role="tablist">
        {(['week', 'month', 'year'] as const).map((p) => (
          <label key={p} class={period === p ? 'on' : ''}>
            <input type="radio" name="period" checked={period === p} onChange={() => { setPeriod(p); setAnchor(d.today) }} />
            {p === 'week' ? 'Week' : p === 'month' ? 'Month' : 'Year'}
          </label>
        ))}
      </div>
      <div class="row" style={{ marginTop: 0 }}>
        <button class="ghost small" aria-label="Earlier" onClick={() => setAnchor(shift(period, anchor, -1))}>‹</button>
        <h3 style={{ margin: 0 }}>{rangeLabel(period, s.from, s.to)}</h3>
        <button class="ghost small" aria-label="Later" disabled={s.to >= d.today} onClick={() => setAnchor(shift(period, anchor, 1))}>›</button>
      </div>

      <div class="stats four">
        <div class="stat"><b>{s.questions}</b><span>questions answered</span></div>
        <div class="stat"><b>{s.questions ? `${Math.round(s.accuracy * 100)}%` : '—'}</b><span>accuracy</span></div>
        <div class="stat"><b>{s.lockinKept}/{s.lockinDays}</b><span>lock-in days kept</span></div>
        <div class="stat streak-tile"><b><Icon name="flame" size={20} />{st}</b><span>day streak</span></div>
      </div>
      <p class="muted stats-extra">{s.reviewsCleared} due reviews cleared · {s.fixedFinished} fixed set{s.fixedFinished === 1 ? '' : 's'} finished{s.fixedAbandoned ? `, ${s.fixedAbandoned} abandoned` : ''}{s.goalTotal ? ` · ${s.goalTotal} questions promised on lock-in days` : ''}</p>

      <div class="days" aria-label="Questions answered per day against your goal">
        {bars.map((b) => (
          <div key={b.key} class={`d ${b.cls}`} title={`${b.label}: ${b.done}${b.target ? ` of ${b.target}` : ''}`}>
            {b.target > 0 && <div class="target" style={{ bottom: `${(b.target / max) * 100}%` }} />}
            <div class="fill" style={{ height: `${(b.done / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <p class="legend"><span>Bars: questions answered</span><span>Dashed line: your goal</span><span>Red: lock-in goal missed</span></p>

      </div>
      <div class="prog-side">
      <section aria-labelledby="weak-h" class="card">
      <h3 id="weak-h">Weak spots</h3>
      {weak.length === 0 && d.pairs.length === 0 ? (
        <p class="muted">Nothing flagged yet. Topics you keep missing show up here.</p>
      ) : (
        <>
          <ul class="weaklist">
            {[...weak].sort((a, b) => a[1].recentAcc - b[1].recentAcc).slice(0, 5).map(([t, i]) => (
              <li key={t}>
                <span><strong>{t}</strong><small class="muted">{Math.round(i.recentAcc * 100)}% recently</small></span>
                <button class="btn ghost small" aria-label={`Practice ${t}`} onClick={() => { setSetupPreset({ kind: 'filter', topics: [t] }); go('setup') }}>Practice</button>
              </li>
            ))}
          </ul>
          {d.pairs.length > 0 && (
            <>
              <p><strong>Easily confused</strong></p>
              <ul>{d.pairs.slice(0, 8).map((p) => <li key={p.a + p.b}>{p.a} vs {p.b} ({p.count}×)</li>)}</ul>
            </>
          )}
          <div class="row">
            {weak.length > 0 && <button class="primary" onClick={() => { setSetupPreset({ kind: 'weak' }); go('setup') }}>Fix my weak spots</button>}
            <button class="ghost" onClick={() => void copy()}>Copy weak spots for Claude</button>
          </div>
          {copied && <p class="muted" style={{ whiteSpace: 'pre-wrap' }}>{copied}</p>}
        </>
      )}
      </section>

      <HowYouMiss />
      {d.stations.length > 0 && (() => {
        const sum = osceSummary(d.stations, d.events)
        const redo = redoList(d.stations, d.events, now())
        return (
          <section aria-labelledby="osce-h" class="osce-progress card">
            <h3 id="osce-h">OSCE</h3>
            <ul class="cov">
              {WARDS.filter((w) => sum.get(w)!.total > 0).map((w) => {
                const s = sum.get(w)!
                return (
                  <li key={w}>
                    <h4>{WARD_LABEL[w]}</h4>
                    <p class="muted" style={{ margin: 0 }}>{s.done ? `${s.done}/${s.total} done, average ${Math.round(s.avg * 100)}%, ${s.criticalMisses} critical miss${s.criticalMisses === 1 ? '' : 'es'}` : `0/${s.total} done`}</p>
                  </li>
                )
              })}
            </ul>
            {redo.length > 0 && (
              <>
                <p><strong>Due for a redo</strong></p>
                <div class="row" style={{ marginTop: 0 }}>
                  {redo.map((st) => (
                    <button key={st.id} class="ghost small" aria-label={`Redo ${st.title}`} onClick={() => { setOpenStation(st.id); go('osce-station') }}>{st.title}</button>
                  ))}
                </div>
              </>
            )}
          </section>
        )
      })()}

      </div>
      </div>
      <ExamCoverage />
      <Readiness />
      <section aria-labelledby="cov-h" class="coverage">
      <h3 id="cov-h">Coverage</h3>
      <p class="muted">{counts.mastered} mastered, {counts.in_progress} in progress, {counts.weak} weak, {counts.not_started} not started</p>
      <div class="seg wide"><div class="seg-track">
        <label class={groupBy === 'subject' ? 'on' : ''}><input type="radio" name="group" checked={groupBy === 'subject'} onChange={() => setGroupBy('subject')} />By PLE subject</label>
        <label class={groupBy === 'course' ? 'on' : ''}><input type="radio" name="group" checked={groupBy === 'course'} onChange={() => setGroupBy('course')} />By course</label>
      </div></div>
      <ul class="cov-rows card">
        {orderedGroups.map((g) => {
          const list = groups.get(g)!
          const c = { mastered: 0, in_progress: 0, weak: 0, not_started: 0 }
          for (const [, i] of list) c[i.status]++
          const isOpen = open.has(g)
          return (
            <li key={g}>
              <button class="cov-row" aria-expanded={isOpen} onClick={() => { const n = new Set(open); isOpen ? n.delete(g) : n.add(g); setOpen(n) }}>
                <span class="cov-name"><strong>{g}</strong><small>{c.mastered} mastered · {c.in_progress} in progress · {c.weak} weak · {c.not_started} new</small></span>
                <Icon name={isOpen ? 'chevronDown' : 'chevron'} size={18} />
                <span class="stack" aria-hidden="true">
                  {(['mastered', 'in_progress', 'weak', 'not_started'] as const).map((k) => c[k] > 0 && <i key={k} class={k} style={{ flex: c[k] }} />)}
                </span>
              </button>
              {isOpen && (
                <ul class="cov-topics">
                  {list.map(([t, info]) => (
                    <li key={t}><span class={`dot ${info.status}`} aria-hidden="true" />{t}<small>{STATUS_LABEL[info.status]}, {info.answered}/{info.total}</small></li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      </section>
    </section>
  )
}
