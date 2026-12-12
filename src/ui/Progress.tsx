import { useState } from 'preact/hooks'
import { addDays, parseLocalDate, SUBJECT_CODES, SUBJECTS } from '../domain/config'
import { summarize, weakSpotExport, type Period } from '../stats/summary'
import type { TopicInfo } from '../stats/coverage'
import { osceSummary, redoList } from '../stats/osce'
import { WARDS } from '../domain/types'
import { WARD_LABEL } from './osceLabels'
import { useApp } from './state'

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

      <div class="stats">
        <div class="stat"><b>{s.questions}</b><span>questions answered</span></div>
        <div class="stat"><b>{s.questions ? `${Math.round(s.accuracy * 100)}%` : '—'}</b><span>accuracy</span></div>
        <div class="stat"><b>{s.lockinKept}/{s.lockinDays}</b><span>lock-in days kept</span></div>
        <div class="stat"><b>{s.goalTotal || '—'}</b><span>questions promised on lock-in days</span></div>
        <div class="stat"><b>{s.fixedFinished}</b><span>fixed sets finished{s.fixedAbandoned ? `, ${s.fixedAbandoned} abandoned` : ''}</span></div>
        <div class="stat"><b>{s.reviewsCleared}</b><span>due reviews cleared</span></div>
      </div>

      <div class="days" aria-label="Questions answered per day against your goal">
        {bars.map((b) => (
          <div key={b.key} class={`d ${b.cls}`} title={`${b.label}: ${b.done}${b.target ? ` of ${b.target}` : ''}`}>
            {b.target > 0 && <div class="target" style={{ bottom: `${(b.target / max) * 100}%` }} />}
            <div class="fill" style={{ height: `${(b.done / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <p class="legend"><span>Bars: questions answered</span><span>Dashed line: your goal</span><span>Red: lock-in goal missed</span></p>

      <h3>Weak spots</h3>
      {weak.length === 0 && d.pairs.length === 0 ? (
        <p class="muted">Nothing flagged yet. Topics you keep missing show up here.</p>
      ) : (
        <>
          <ul class="weaklist">
            {weak.map(([t, i]) => <li key={t}>{t} <span class="muted">({Math.round(i.recentAcc * 100)}% recently)</span></li>)}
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

      {d.stations.length > 0 && (() => {
        const sum = osceSummary(d.stations, d.events)
        const redo = redoList(d.stations, d.events, now())
        return (
          <section aria-labelledby="osce-h" class="osce-progress">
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

      <h3>Coverage</h3>
      <p class="muted">{counts.mastered} mastered, {counts.in_progress} in progress, {counts.weak} weak, {counts.not_started} not started</p>
      <div class="seg tabs">
        <label class={groupBy === 'subject' ? 'on' : ''}><input type="radio" name="group" checked={groupBy === 'subject'} onChange={() => setGroupBy('subject')} />By PLE subject</label>
        <label class={groupBy === 'course' ? 'on' : ''}><input type="radio" name="group" checked={groupBy === 'course'} onChange={() => setGroupBy('course')} />By course</label>
      </div>
      <ul class="cov">
        {orderedGroups.map((g) => (
          <li key={g}>
            <h4>{g}</h4>
            <ul class="topics">
              {groups.get(g)!.map(([t, info]) => (
                <li key={t} class={`topic ${info.status}`} title={STATUS_LABEL[info.status]}>
                  {t}<small>{STATUS_LABEL[info.status]}, {info.answered}/{info.total}</small>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  )
}
