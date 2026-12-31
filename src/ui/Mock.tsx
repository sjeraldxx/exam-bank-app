import { useMemo, useState } from 'preact/hooks'
import { SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { newId } from '../events/log'
import { abandon, finish, startSession } from '../session/engine'
import { selectQuestions } from '../session/select'
import { blockMinutes, MOCK_ITEM_CHOICES, MOCK_MINUTES_DEFAULT, mockBoards, type MockBoard } from '../stats/mock'
import { PASS_AVERAGE, SUBJECT_FLOOR } from '../stats/readiness'
import { Icon } from './Icon'
import { useApp } from './state'

const pct = (x: number) => `${Math.round(x * 100)}%`
const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function VerdictLine({ board }: { board: MockBoard }) {
  const v = board.verdict!
  return (
    <p class={v.passes ? 'verdict-line pass' : 'verdict-line fail'}>
      <strong>{v.passes ? 'Would pass' : 'Would not pass'}</strong> · general average {pct(v.average)}
      {v.belowFloor.length > 0 && <> · under 50%: {v.belowFloor.map((s) => SUBJECTS[s].name).join(', ')}</>}
    </p>
  )
}

export function Mock() {
  const { data, record, now, go, rand, session, setSession } = useApp()
  const d = data!
  const subjects = SUBJECT_CODES.filter((s) => d.bank.some((q) => q.subject === s))
  const boards = useMemo(() => mockBoards(d.events, subjects), [d.events, subjects.join()])
  const open = [...boards].reverse().find((b) => !b.complete) ?? null
  const done = boards.filter((b) => b.complete).reverse()
  const [items, setItems] = useState<number>(100)
  const [minutes, setMinutes] = useState(MOCK_MINUTES_DEFAULT)
  const [confirmNew, setConfirmNew] = useState(false)

  const startMock = async () => {
    await record([{ kind: 'mock', id: newId(), at: now().toISOString(), device: d.settings.device, mockId: newId(), itemsPerSubject: items, minutesPer100: Math.max(10, minutes) }])
    setConfirmNew(false)
  }

  const startBlock = async (board: MockBoard, subject: SubjectCode) => {
    if (session && !session.practice) {
      const old = (session.cfg.fixed ? abandon : finish)(session.state, session.cfg, now().toISOString())
      await record(old.events)
    }
    const pool = d.bank.filter((q) => q.subject === subject && !q.case)
    const ctx = { schedule: d.schedule, weakTopics: d.weakTopics, now: now(), rand, hasMedia: (p: string) => d.media.has(p) }
    const questions = selectQuestions(pool, { kind: 'random' }, board.start.itemsPerSubject, ctx)
    if (!questions.length) return
    const mins = blockMinutes(questions.length, board.start.minutesPer100)
    const cfg = {
      questions, mode: 'exam' as const, fixed: true, secondsPerItem: d.settings.examSeconds, device: d.settings.device,
      dueIds: new Set(d.due), totalSeconds: mins * 60, mock: { mockId: board.start.mockId, subject }, label: `Mock board · ${SUBJECTS[subject].name}`,
    }
    setSession({ cfg, state: startSession(cfg, rand, Date.now()), practice: false })
    go('quiz')
  }

  const setup = (
    <div class="card mock-setup">
      <h3>Start a mock board exam</h3>
      <p class="muted">One block per PLE subject, timed and scored like the board: you pass with a general average of at least {pct(PASS_AVERAGE)} and no subject under {pct(SUBJECT_FLOOR)}. Take the blocks in any order, over as many days as you like.</p>
      <fieldset class="seg wide">
        <legend>Items per subject</legend>
        <div class="seg-track">
          {MOCK_ITEM_CHOICES.map((n) => (
            <label key={n} class={items === n ? 'on' : ''}>
              <input type="radio" name="mockitems" checked={items === n} onChange={() => setItems(n)} />
              {n}{n === 100 ? ' (board length)' : ''}
            </label>
          ))}
        </div>
      </fieldset>
      <label class="field">
        Minutes per 100 items
        <input type="number" inputMode="numeric" min={10} max={300} value={minutes} onInput={(e) => setMinutes(Number((e.target as HTMLInputElement).value) || MOCK_MINUTES_DEFAULT)} />
      </label>
      <p class="muted small-note">Each {items}-item block gets {blockMinutes(items, minutes)} minutes. Set this to match your school's or the PRC's current timing. The clock stops if you pause.</p>
      <button class="btn primary" onClick={() => void startMock()}>Start mock board</button>
    </div>
  )

  return (
    <section class="mock">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => go('home')}><Icon name="back" /></button>
        <h2>Mock board exam</h2>
      </div>

      {open ? (
        <div class="card">
          <h3>Mock started {dateText(open.start.at)}</h3>
          <p class="muted">{open.blocks.size} of {subjects.length} subjects done · {open.start.itemsPerSubject} items, {blockMinutes(open.start.itemsPerSubject, open.start.minutesPer100)} minutes each</p>
          <div class="bar"><span style={{ width: `${(open.blocks.size / subjects.length) * 100}%` }} /></div>
          <ul class="mock-blocks">
            {subjects.map((s) => {
              const b = open.blocks.get(s)
              const score = b ? b.correct / Math.max(1, b.total) : 0
              return (
                <li key={s} class={b ? (score < SUBJECT_FLOOR ? 'done low' : 'done') : ''}>
                  <span class="mb-name">{SUBJECTS[s].name}</span>
                  {b
                    ? <span class="mb-score"><strong>{pct(score)}</strong><small>{b.correct}/{b.total}</small></span>
                    : <button class="btn primary small" aria-label={`Start ${SUBJECTS[s].name} block`} onClick={() => void startBlock(open, s)}>Start</button>}
                </li>
              )
            })}
          </ul>
          {open.blocks.size > 0 && (() => {
            const scores = [...open.blocks.values()].map((b) => b.correct / Math.max(1, b.total))
            return <p class="muted">Average so far: {pct(scores.reduce((a, x) => a + x, 0) / scores.length)}</p>
          })()}
          {!confirmNew
            ? <button class="ghost small" onClick={() => setConfirmNew(true)}>Start a different mock instead</button>
            : setup}
        </div>
      ) : setup}

      {done.length > 0 && (
        <section class="card" aria-labelledby="mock-hist">
          <h3 id="mock-hist">Finished mocks</h3>
          <ul class="mock-history">
            {done.map((b) => (
              <li key={b.start.mockId}>
                <p><strong>{dateText(b.start.at)}</strong> · {b.start.itemsPerSubject} items per subject</p>
                <VerdictLine board={b} />
                <p class="muted small-note">
                  {subjects.map((s) => { const x = b.blocks.get(s); return x ? `${SUBJECTS[s].name.split(' ')[0]} ${pct(x.correct / Math.max(1, x.total))}` : null }).filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}
