import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { newId } from '../events/log'
import { caseRating, FREQUENCIES, gradeChoose, gradeDose, rxSchedule, shuffled, UNITS, type DoseInput } from '../rx/grade'
import { rxKey, type DoseStep, type DrugCard, type RxCase, type RxStep } from '../rx/types'
import { Icon } from './Icon'
import { ReportProblem } from './ReportProblem'
import { useApp } from './state'


/** Study shortcut. */
export function PrescribeCard() {
  const { data: d, go } = useApp()
  const sched = rxSchedule(d!.events)
  const due = d!.rxDue.filter((c) => sched.has(rxKey(c.id))).length
  const text = !d!.rxCases.length ? 'Cases arrive on sync' : due ? `${due} case${due === 1 ? '' : 's'} due` : `${d!.rxCases.length} cases`
  return (
    <button class="shortcut" onClick={() => go('prescribe')}>
      <Icon name="pill" /><strong>Prescribe</strong><span>{text}</span>
    </button>
  )
}

function DrugDialog({ drug, onClose }: { drug: DrugCard; onClose: () => void }) {
  const list = (title: string, items?: string[]) => items?.length ? <><h4>{title}</h4><ul>{items.map((x) => <li key={x}>{x}</li>)}</ul></> : null
  const line = (title: string, text?: string) => text ? <><h4>{title}</h4><p>{text}</p></> : null
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    close.current?.focus()
    const body = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab') { e.preventDefault(); close.current?.focus() }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = body; opener?.focus?.() }
  }, [])
  return (
    <div class="rx-overlay" onClick={onClose}>
      <div class="rx-drug card" role="dialog" aria-modal="true" aria-labelledby={`drug-${drug.id}`} onClick={(e) => e.stopPropagation()}>
        <div class="rx-drug-head">
          <div><h3 id={`drug-${drug.id}`}>{drug.name}</h3><p class="muted">{drug.class}</p></div>
          <button ref={close} class="iconbtn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        {drug.boxedWarning && <div class="rx-boxed"><strong>Boxed warning</strong><p>{drug.boxedWarning}</p></div>}
        {line('How it works', drug.moa)}
        {list('Used for', drug.indications)}
        {list('Do not use / caution', drug.contraindications)}
        {list('Side effects', drug.sideEffects)}
        {line('Pregnancy', drug.pregnancy)}
        {line('Breastfeeding', drug.lactation)}
        {line('Kidneys and liver', drug.renal)}
        {list('Interactions', drug.interactions)}
        {line('Monitor', drug.monitoring)}
        {list('Forms in the Philippines', drug.forms)}
        <p class="muted small">Sources: {drug.sources.join('; ')}</p>
      </div>
    </div>
  )
}

function useDrugDialog() {
  const { data } = useApp()
  const [open, setOpen] = useState<string | null>(null)
  const drug = open ? data!.drugs.get(open) : undefined
  return {
    chip: (id: string) => {
      const dr = data!.drugs.get(id)
      return dr ? <button key={id} class="chip rx-chip" onClick={() => setOpen(id)}><Icon name="pill" size={16} />{dr.name}</button> : null
    },
    dialog: drug ? <DrugDialog drug={drug} onClose={() => setOpen(null)} /> : null,
    open: setOpen,
  }
}

export function Prescribe() {
  const { data: d, go, setRxCaseId } = useApp()
  const [find, setFind] = useState('')
  const drugs = useDrugDialog()
  const sched = rxSchedule(d!.events)
  const conditions = useMemo(() => {
    const m = new Map<string, RxCase[]>()
    for (const c of d!.rxCases) m.set(c.condition, [...(m.get(c.condition) ?? []), c])
    return [...m].sort((a, b) => a[0].localeCompare(b[0]))
  }, [d!.rxCases])
  const lastRating = (c: RxCase) => {
    let r: { at: string; rating: string } | undefined
    for (const e of d!.events) if (e.kind === 'recall' && e.itemId === rxKey(c.id) && (!r || e.at > r.at)) r = e
    return r?.rating
  }
  const start = (pool: RxCase[]) => {
    // Due or never-done cases first; otherwise the one that comes due soonest.
    const soonest = [...pool].sort((a, b) => (sched.get(rxKey(a.id))?.due.getTime() ?? 0) - (sched.get(rxKey(b.id))?.due.getTime() ?? 0))[0]
    const next = d!.rxDue.find((c) => pool.includes(c)) ?? soonest
    if (!next) return
    setRxCaseId(next.id)
    go('rxcase')
  }
  const shown = [...d!.drugs.values()].filter((x) => `${x.name} ${x.class}`.toLowerCase().includes(find.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name))
  const dueCount = d!.rxDue.filter((c) => sched.has(rxKey(c.id))).length
  return (
    <section class="prescribe">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => go('home')}><Icon name="back" /></button>
        <h2>Prescribe</h2>
      </div>
      {!d!.rxCases.length ? (
        <div class="empty">
          <p><strong>Cases arrive when you sync.</strong> They come from your data repo, the same way lessons do.</p>
          <button class="btn primary" onClick={() => go('settings')}>Go to sync settings</button>
        </div>
      ) : (
        <>
          <p class="muted">Pick the right drug, write the dose, then handle the twist. {dueCount ? `${dueCount} case${dueCount === 1 ? '' : 's'} due for review.` : ''}</p>
          <button class="btn primary block" onClick={() => start(d!.rxCases)}>Start a case</button>
          <h3>Conditions</h3>
          <ul class="rx-conditions">
            {conditions.map(([name, cs]) => {
              const done = cs.filter((c) => sched.has(rxKey(c.id)))
              const good = done.filter((c) => lastRating(c) === 'good').length
              return (
                <li key={name}>
                  <button class="rx-condition" onClick={() => start(cs)}>
                    <strong>{name}</strong>
                    <span class="muted">{cs[0].system} · {done.length}/{cs.length} done{done.length ? ` · ${good} right last time` : ''}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {d!.drugs.size > 0 && (
        <>
          <h3>Drugs</h3>
          <label class="field">Find a drug<input value={find} onInput={(e) => setFind((e.target as HTMLInputElement).value)} /></label>
          <ul class="rx-druglist" aria-label="Drugs">
            {shown.map((x) => <li key={x.id}><button class="chip" onClick={() => drugs.open(x.id)}>{x.name}</button></li>)}
          </ul>
        </>
      )}
      {drugs.dialog}
    </section>
  )
}

type Result = { ok: boolean; picked?: string[]; dose?: DoseInput; parts?: { dose: boolean; frequency: boolean; duration: boolean } }

const keyText = (s: DoseStep) => `${s.min === s.max ? s.min : `${s.min}–${s.max}`} ${s.unit}, ${s.frequency.join(' or ')}${s.days ? `, for ${s.days[0] === s.days[1] ? s.days[0] : `${s.days[0]}–${s.days[1]}`} days` : ''}`

function StepView({ step, result, onCheck, drugs }: { step: RxStep; result?: Result; onCheck: (r: Result) => void; drugs: ReturnType<typeof useDrugDialog> }) {
  const [picked, setPicked] = useState<string[]>([])
  // Shuffled once per showing of the step, so the answer's position is no clue.
  const [order] = useState(() => (step.type === 'choose' ? shuffled(step.options) : []))
  const [dose, setDose] = useState<DoseInput>({ amount: '', unit: '', frequency: '', days: '' })
  const locked = !!result
  const multi = step.type === 'choose' && step.answer.length > 1
  const pick = (id: string) => setPicked(multi ? (picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]) : [id])
  const check = () => {
    if (step.type === 'choose') onCheck({ ok: gradeChoose(step, picked), picked })
    else { const g = gradeDose(step, dose); onCheck({ ok: g.ok, dose, parts: g.parts }) }
  }
  const ready = step.type === 'choose' ? picked.length > 0 : dose.amount.trim() !== '' && dose.unit !== '' && dose.frequency !== ''
  const optClass = (id: string) => {
    if (step.type !== 'choose') return 'opt'
    if (!locked) return picked.includes(id) ? 'opt picked' : 'opt'
    if (step.answer.includes(id)) return 'opt right'
    return picked.includes(id) ? 'opt wrong' : 'opt faded'
  }
  const linked = [...new Set([...(step.drugs ?? []), ...(step.type === 'dose' ? [step.drug] : [])])]
  return (
    <div class="rx-step">
      {step.twist && <p class="notice rx-twist"><strong>Then:</strong> {step.twist}</p>}
      <p class="rx-prompt"><strong>{step.prompt}</strong>{multi && <span class="muted"> Choose all that apply.</span>}</p>
      {step.type === 'choose' ? (
        <div class="options">
          {order.map((o) => (
            <button key={o.id} class={optClass(o.id)} disabled={locked} aria-pressed={picked.includes(o.id)} onClick={() => pick(o.id)}>{o.text}</button>
          ))}
        </div>
      ) : (
        <div class="rx-dose">
          <label class="field">Dose<input inputMode="decimal" value={dose.amount} disabled={locked} onInput={(e) => setDose({ ...dose, amount: (e.target as HTMLInputElement).value })} /></label>
          <label class="field">Unit<select value={dose.unit} disabled={locked} onChange={(e) => setDose({ ...dose, unit: (e.target as HTMLSelectElement).value })}><option value="">Choose</option>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
          <label class="field">How often<select value={dose.frequency} disabled={locked} onChange={(e) => setDose({ ...dose, frequency: (e.target as HTMLSelectElement).value })}><option value="">Choose</option>{FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
          <label class="field">For how many days<input inputMode="numeric" value={dose.days} disabled={locked} onInput={(e) => setDose({ ...dose, days: (e.target as HTMLInputElement).value })} /></label>
        </div>
      )}
      {!locked && <p class="muted small">{step.type === 'choose' ? 'You can change your pick until you tap Check.' : 'Give the amount per dose for this patient: the number only, then pick the unit. Leave days blank for a single dose or long-term drug.'}</p>}
      {!locked && <button class="btn primary" disabled={!ready} onClick={check}>Check</button>}
      {result && (
        <div class={result.ok ? 'feedback ok' : 'feedback miss'}>
          <p class="verdict">{result.ok ? 'Right.' : 'Not quite.'}</p>
          {step.type === 'dose' && result.parts && (
            <>
              <p>Dose: {result.parts.dose ? 'right' : 'not quite'} · Frequency: {result.parts.frequency ? 'right' : 'not quite'} · Duration: {result.parts.duration ? 'right' : 'not quite'}</p>
              <p><strong>Key:</strong> {keyText(step)}</p>
            </>
          )}
          <p class="explain">{step.why}</p>
          {step.type === 'choose' && step.whyNot && (result.picked ?? []).filter((p) => !step.answer.includes(p) && step.whyNot![p]).map((p) => (
            <p key={p} class="whywrong"><strong>Why not {step.options.find((o) => o.id === p)!.text}:</strong> {step.whyNot![p]}</p>
          ))}
          {linked.length > 0 && <div class="rx-chips">{linked.map(drugs.chip)}</div>}
        </div>
      )}
    </div>
  )
}

export function RxCasePlayer() {
  const { data: d, go, record, now, rxCaseId, setRxCaseId } = useApp()
  const c = d!.rxCases.find((x) => x.id === rxCaseId)
  const [results, setResults] = useState<Result[]>([])
  const [at, setAt] = useState(0)
  const [finished, setFinished] = useState(false)
  const drugs = useDrugDialog()
  useEffect(() => { if (!c) go('prescribe') }, [c])
  if (!c) return null
  const misses = results.filter((r) => !r.ok).length
  const last = at === c.steps.length - 1
  const finish = async () => {
    setFinished(true)
    await record([{ kind: 'recall', id: newId(), at: now().toISOString(), device: d!.settings.device, itemId: rxKey(c.id), rating: caseRating(misses) }])
    window.scrollTo?.(0, 0)
  }
  const nextCase = () => {
    const n = d!.rxDue.find((x) => x.id !== c.id)
    if (!n) { go('prescribe'); return }
    setRxCaseId(n.id)
  }
  const p = c.patient
  return (
    <section class="rxcase">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => go('prescribe')}><Icon name="back" /></button>
        <h2>{c.title}</h2>
      </div>
      <p class="meta">{c.condition} · {c.setting}{!c.verified && <span class="badge">Unchecked</span>}</p>
      <div class="card rx-patient">
        <p class="muted">{[p.age, p.sex === 'M' ? 'male' : 'female', p.weightKg ? `${p.weightKg} kg` : '', ...(p.flags ?? [])].filter(Boolean).join(' · ')}</p>
        <p>{c.text}</p>
      </div>
      {!finished && c.steps.slice(0, at + 1).map((s, i) => (
        <StepView key={`${c.id}-${i}`} step={s} result={results[i]} drugs={drugs} onCheck={(r) => setResults((rs) => { const n = [...rs]; n[i] = r; return n })} />
      ))}
      {!finished && results[at] && (
        <div class="row end">
          {last ? <button class="btn primary" onClick={() => void finish()}>Finish case</button> : <button class="btn primary" onClick={() => setAt(at + 1)}>Next</button>}
        </div>
      )}
      {finished && (
        <div class="card rx-summary">
          <h3>{c.steps.length - misses} of {c.steps.length} steps right</h3>
          <p class="muted">{misses === 0 ? 'This case comes back after a longer gap.' : 'This case comes back soon so it sticks.'}</p>
          <h4>Treatment lines</h4>
          <ul class="rx-lines">{c.lines.map((l) => <li key={l.line}><strong>{l.line}:</strong> <span>{l.text}</span></li>)}</ul>
          {c.drugs.length > 0 && <div class="rx-chips">{c.drugs.map(drugs.chip)}</div>}
          <p class="muted small">Sources: {c.sources.join('; ')}</p>
          <div class="row">
            <button class="btn primary" onClick={nextCase}>Next case</button>
            <button class="btn ghost" onClick={() => go('prescribe')}>Back to Prescribe</button>
          </div>
        </div>
      )}
      <ReportProblem key={c.id} qid={rxKey(c.id)} device={d!.settings.device} />
      {drugs.dialog}
    </section>
  )
}
