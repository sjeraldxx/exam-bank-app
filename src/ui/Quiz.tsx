import { useEffect, useState } from 'preact/hooks'
import type { Confidence, Letter } from '../domain/types'
import { newId } from '../events/log'
import { abandon, answer, answeredCount, blockRemaining, canEnd, finish, flushAttempts, markConfused, next, pauseBlock, rateConfidence, remainingSeconds, resumeBlock, type SessionState } from '../session/engine'
import { MediaImage } from './MediaImage'
import { useApp } from './state'
import { Icon } from './Icon'
import { ClaudeButtons, LawBadge, MissReasonChips } from './ReviewTools'
import { NotesLink } from './NotesLink'

const POS = ['A', 'B', 'C', 'D', 'E']

export function Quiz() {
  const { session, setSession, setReview, record, go, data, now } = useApp()
  const { cfg, practice } = session!
  const s = session!.state
  const q = cfg.questions[s.index]
  const order = s.orders[s.index]
  const draft = s.answers[s.index]
  const last = s.index === cfg.questions.length - 1
  const rated = !!draft?.confidence
  const exam = cfg.mode === 'exam'
  const [confirmAbandon, setConfirmAbandon] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [note, setNote] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(cfg.secondsPerItem)
  const blockClock = !!cfg.totalSeconds
  const [blockLeft, setBlockLeft] = useState(() => blockRemaining(s, cfg, Date.now()))

  const update = (state: SessionState) => setSession({ ...session!, state })
  // Leaving a question records it right away (practice rounds are never recorded).
  const flushAnd = (state: SessionState) => {
    if (practice) return state
    const out = flushAttempts(state, cfg)
    if (out.events.length) void record(out.events)
    return out.state
  }

  const end = async (kind: 'finish' | 'abandon', state: SessionState = s) => {
    const out = (kind === 'finish' ? finish : abandon)(state, cfg, now().toISOString())
    if (!practice) await record(out.events)
    setReview({ cfg, state: out.state, practice })
    setSession(null)
    go('review')
  }

  // Mock block clock: one countdown for the whole block; when it runs out the block is scored as it stands.
  useEffect(() => {
    if (!blockClock) return
    let st = s
    if (s.blockResumedAt == null) { st = resumeBlock(s, Date.now()); update(st) }
    const t = setInterval(() => {
      const left = blockRemaining(st, cfg, Date.now())
      setBlockLeft(left)
      if (left <= 0) { clearInterval(t); void end('finish', st) }
    }, 500)
    return () => clearInterval(t)
  }, [blockClock, s.blockResumedAt, s.index, !!draft, draft?.confidence])

  // Exam timer: one per question, restarts when the question changes.
  useEffect(() => {
    if (!exam || draft || blockClock) return
    setSecondsLeft(remainingSeconds(s, cfg, Date.now()))
    const t = setInterval(() => {
      const left = remainingSeconds(s, cfg, Date.now())
      setSecondsLeft(left)
      if (left <= 0) {
        clearInterval(t)
        let st = rateConfidence(answer(s, cfg, null, Date.now()), 'guessed')
        if (!last) st = next(flushAnd(st), Date.now())
        update(st)
      }
    }, 250)
    return () => clearInterval(t)
  }, [s.index, !!draft, exam])

  const choose = (l: Letter) => update(answer(s, cfg, l, Date.now()))
  const rate = (c: Confidence) => {
    let st = rateConfidence(s, c)
    if (exam && !last) st = next(flushAnd(st), Date.now())
    update(st)
  }
  const goNext = () => update(next(flushAnd(s), Date.now()))
  const pause = () => {
    update(flushAnd(blockClock ? pauseBlock(s, Date.now()) : s))
    go('home')
  }

  const allDone = answeredCount(s) === cfg.questions.length && cfg.questions.every((_, i) => s.answers[i]?.confidence)
  const showFinish = (last && rated) || (cfg.fixed && allDone)
  const reveal = !exam && rated
  const topics = [...new Set(data!.bank.map((x) => x.topic))].filter((t) => t !== q.topic).sort()

  const optClass = (l: Letter) => {
    if (!draft) return 'opt'
    if (!reveal) return draft.chosen === l ? 'opt picked' : 'opt'
    if (l === q.answer) return 'opt right'
    if (draft.chosen === l) return 'opt wrong'
    return 'opt faded'
  }

  const flagQuestion = async () => {
    await record([{ kind: 'flag', id: newId(), at: now().toISOString(), device: cfg.device, qid: q.id, note: note.trim() || 'No details' }])
    setReporting(false)
    setNote('')
  }
  const isVerified = data!.bank.find((x) => x.id === q.id)?.verified ?? q.verified
  const hasMedia = q.media.length > 0 || !!(q.case && data!.cases.get(q.case))
  const toggleVerified = () => record([{ kind: 'verify', id: newId(), at: now().toISOString(), device: cfg.device, qid: q.id, verified: !isVerified }])

  return (
    <section class="quiz">
      <div class="quizbar">
        <p class="count">Question {s.index + 1} of {cfg.questions.length}</p>
        {exam && !draft && !blockClock && <p class={secondsLeft <= 10 ? 'timer low' : 'timer'} aria-live="polite">{secondsLeft}s</p>}
        {blockClock && <p class={blockLeft <= 300 ? 'timer low' : 'timer'} aria-label="Time left in this block">{Math.floor(blockLeft / 60)}:{String(blockLeft % 60).padStart(2, '0')}</p>}
        <div class="quizctl">
          {cfg.fixed ? (
            <>
              <button class="ghost small" onClick={pause}>Pause</button>
              {!confirmAbandon
                ? <button class="ghost small" onClick={() => setConfirmAbandon(true)}>Abandon</button>
                : <button class="danger small" onClick={() => void end('abandon')}>Abandon (counts as abandoned)</button>}
            </>
          ) : (
            canEnd(s, cfg) && <button class="ghost small" onClick={() => void end('finish')}>End session</button>
          )}
        </div>
      </div>
      <div class="bar thin"><span style={{ width: `${(answeredCount(s) / cfg.questions.length) * 100}%` }} /></div>

      <div class={`quiz-panes ${hasMedia ? 'has-media' : 'no-media'}`}>
      {hasMedia && <div class="quiz-media">
      {q.case && data!.cases.get(q.case) && (
        <details class="case" open>
          <summary>{data!.cases.get(q.case)!.title || 'Case'}</summary>
          <p>{data!.cases.get(q.case)!.text}</p>
          {data!.cases.get(q.case)!.media.map((m) => <MediaImage key={m} path={m} />)}
        </details>
      )}
      {q.media.map((m) => <MediaImage key={m} path={m} />)}
      </div>}
      <div class="quiz-body">
      <p class="meta">{q.topic}{!isVerified && <span class="badge">Unchecked</span>}</p>
      <p class="stem" data-testid="stem">{q.stem}</p>

      <div class="options">
        {order.map((l, i) => (
          <button key={l} class={optClass(l)} disabled={!!draft} onClick={() => choose(l)} aria-pressed={draft?.chosen === l}>
            <span class="key">{POS[i]}.</span> <span class="opt-text">{q.options[l]}</span>
            {optClass(l) === 'opt right' && <Icon name="check" label="Correct" />}
            {optClass(l) === 'opt wrong' && <Icon name="close" label="Wrong" />}
          </button>
        ))}
      </div>

      {draft && !rated && (
        <div class="confidence" role="group" aria-label="How sure were you?">
          <p>How sure were you?</p>
          <div class="seg-track">
            <button onClick={() => rate('sure')}>Sure</button>
            <button onClick={() => rate('unsure')}>Unsure</button>
            <button onClick={() => rate('guessed')}>Guessed</button>
          </div>
        </div>
      )}

      {reveal && draft && (
        <div class={draft.chosen === q.answer ? 'feedback ok' : 'feedback miss'}>
          <p class="verdict">
            {draft.chosen === q.answer
              ? draft.confidence === 'guessed' ? 'Correct, but a guess — it will come back soon.' : 'Correct.'
              : `The answer is ${POS[order.indexOf(q.answer)]}. ${q.options[q.answer]}.`}
          </p>
          <p class="explain">{q.explanation}</p>
          {draft.chosen && draft.chosen !== q.answer && q.whyWrong[draft.chosen] && (
            <p class="whywrong"><strong>Why not {q.options[draft.chosen]}:</strong> {q.whyWrong[draft.chosen]}</p>
          )}
          {q.hook && <p class="hook">{q.hook}</p>}
          {q.contrast && <p class="muted">Often confused with {q.contrast}.</p>}
          <LawBadge q={q} />
          {!practice && (draft.chosen !== q.answer || draft.confidence === 'guessed') && <MissReasonChips sessionId={s.id} qid={q.id} />}
          <ClaudeButtons q={q} chosen={draft.chosen} />
          <NotesLink key={q.id} q={q} />
          <div class="tools">
            <label class="field inline">
              I mixed this up with
              <select value={draft.confusedWith ?? ''} onChange={(e) => update(markConfused(s, (e.target as HTMLSelectElement).value))}>
                <option value="">—</option>
                {topics.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <button class="ghost small" onClick={() => void toggleVerified()}>{isVerified ? 'Mark as unchecked' : 'Mark as checked'}</button>
            <button class="ghost small" onClick={() => setReporting(!reporting)}>Report a problem</button>
          </div>
          {reporting && (
            <div class="report">
              <label class="field">
                What's wrong with this question?
                <textarea rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
              </label>
              <button class="primary small" onClick={() => void flagQuestion()}>Send report</button>
            </div>
          )}
        </div>
      )}

      <div class="row end">
        {reveal && !last && <button class="primary" onClick={goNext}>Next question</button>}
        {showFinish && <button class="primary" onClick={() => void end('finish')}>Finish</button>}
      </div>
      </div>
      </div>
    </section>
  )
}
