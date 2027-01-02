import { useEffect } from 'preact/hooks'
import { localDate, parseLocalDate } from '../domain/config'
import { isCorrect, reviewItems, startSession } from '../session/engine'
import { MediaImage } from './MediaImage'
import { useApp } from './state'
import { sessionCheer } from '../personal/cheers'
import { ProgressRing } from './ProgressRing'
import { startPlanRound } from './planSession'
import { ClaudeButtons, LawBadge, MissReasonChips } from './ReviewTools'
import { TeachBack } from './TeachBack'
import { Icon } from './Icon'
import { ReportProblem } from './ReportProblem'
import { SUBJECTS } from '../domain/config'

export function whenText(due: Date, now: Date): string {
  const days = Math.round((parseLocalDate(localDate(due)).getTime() - parseLocalDate(localDate(now)).getTime()) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days < 14) return `in ${days} days`
  if (days < 60) return `in ${Math.round(days / 7)} weeks`
  return `in ${Math.round(days / 30)} months`
}

const mmss = (ms: number) => { const t = Math.round(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }

export function Review() {
  const app = useApp()
  const { review, data, go, setSession, setReview, rand, now } = app
  useEffect(() => {
    if (!review) go('home')
  }, [review])
  if (!review) return null
  const { cfg, state, practice } = review
  const answered = state.answers.map((d, i) => (d ? { q: cfg.questions[i], d } : null)).filter(Boolean) as { q: (typeof cfg.questions)[number]; d: NonNullable<(typeof state.answers)[number]> }[]
  const right = answered.filter(({ q, d }) => isCorrect(q, d)).length
  const items = reviewItems(state, cfg)
  const pct = answered.length ? Math.round((right / answered.length) * 100) : 0
  const totalMs = answered.reduce((a, { d }) => a + (d.ms || 0), 0)
  const cheer = sessionCheer(right, answered.length, data!.name, state.answers.length + right)

  const byTopic = new Map<string, { right: number; total: number }>()
  for (const { q, d } of answered) {
    const t = byTopic.get(q.topic) ?? { right: 0, total: 0 }
    t.total++
    if (isCorrect(q, d)) t.right++
    byTopic.set(q.topic, t)
  }
  const weakest = [...byTopic].filter(([, t]) => t.right < t.total).sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total)[0]

  const comeback = items
    .map((it) => ({ it, due: data!.schedule.get(it.question.id)?.due }))
    .filter((x) => x.due)
  const uniqueWhen = [...new Set(comeback.map((x) => whenText(x.due!, now())))]

  const retry = () => {
    const questions = items.map((x) => x.question)
    const c = { ...cfg, questions, mode: 'tutor' as const, fixed: false }
    setSession({ cfg: c, state: startSession(c, rand, Date.now()), practice: true })
    setReview(null)
    go('quiz')
  }

  return (
    <section class="review">
      <div class="summary card">
        <ProgressRing value={right} max={Math.max(1, answered.length)} label="Score" size={96} />
        <div>
          <h2>{state.status === 'abandoned' ? 'Set abandoned' : cheer.title}</h2>
          <p class="score"><strong>{right}/{answered.length}</strong> <span>({pct}%) · {mmss(totalMs)}</span></p>
          <p class="muted">{cheer.body}</p>
        </div>
      </div>
      {practice && <p class="muted">Practice round — not counted in your schedule or stats.</p>}
      {cfg.mock && state.status === 'finished' && (
        <p class="notice">{SUBJECTS[cfg.mock.subject].name} block saved to your mock board: {right}/{cfg.questions.length} ({Math.round((right / cfg.questions.length) * 100)}%){answered.length < cfg.questions.length ? `, with ${cfg.questions.length - answered.length} unanswered counted wrong` : ''}.</p>
      )}
      {weakest && <p>Weakest today: {weakest[0]} ({weakest[1].right}/{weakest[1].total})</p>}

      {items.length === 0 ? <p class="good">Nothing missed and no guesses. Well done.</p> : (
        <>
          <h3>{items.length === 1 ? '1 to go over' : `${items.length} to go over`}</h3>
          <ul class="missed" aria-label="Missed questions">
            {items.map(({ question: q, draft, correct }) => (
              <li key={q.id}>
                {q.media.slice(0, 1).map((m) => <MediaImage key={m} path={m} />)}
                <p class="stem small">{q.stem}</p>
                <p class="yours">
                  {correct ? 'You guessed right: ' : draft.chosen ? `You chose: ${q.options[draft.chosen]}. ` : 'Time ran out. '}
                  {!correct && <>Answer: <strong>{q.options[q.answer]}</strong></>}
                  {correct && <strong>{q.options[q.answer]}</strong>}
                </p>
                <p class="explain">{q.explanation}</p>
                {q.hook && <p class="hook">{q.hook}</p>}
                <LawBadge q={q} />
                {!practice && <MissReasonChips sessionId={state.id} qid={q.id} />}
                <ClaudeButtons q={q} chosen={draft.chosen} />
                <TeachBack key={'tb-' + q.id} q={q} device={data!.settings.device} />
                <ReportProblem qid={q.id} device={cfg.device} withVerify />
              </li>
            ))}
          </ul>
          {!practice && uniqueWhen.length > 0 && (
            <p class="muted">These come back {uniqueWhen.join(', ')}, then at growing gaps until they stick.</p>
          )}
        </>
      )}
      <div class="row">
        {items.length > 0 && <button class="ghost" onClick={retry}>Retry missed now</button>}
        {items.length > 0 && <button class="ghost" onClick={() => { app.setRecallSet({ title: 'Recall sheet: this session', qids: items.map((x) => x.question.id) }); go('recall') }}><Icon name="sheet" size={18} />Recall sheet</button>}
        {cfg.mock && <button class="btn primary" onClick={() => { setReview(null); go('mock') }}>Back to mock board</button>}
        {cfg.label === "Today's plan" && !practice && <button class="btn primary" onClick={() => { setReview(null); if (!startPlanRound(app)) go('home') }}>Next round of today's plan</button>}
        <button class={cfg.mock || cfg.label === "Today's plan" ? 'btn ghost' : 'btn primary'} onClick={() => { setReview(null); go('home') }}>Back to Study</button>
      </div>
    </section>
  )
}
