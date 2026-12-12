import { useMemo, useState } from 'preact/hooks'
import { SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { abandon, finish, startSession } from '../session/engine'
import { selectQuestions, type Scope } from '../session/select'
import { useApp } from './state'

type ScopeKind = 'due' | 'weak' | 'random' | 'unverified' | 'filter'
const SCOPES: [ScopeKind, string, string][] = [
  ['due', 'Due reviews', 'Questions the schedule says to see again now'],
  ['weak', 'Weak spots', 'Topics you keep missing'],
  ['random', 'Random', 'Anything from the whole bank'],
  ['filter', 'Choose topics', 'Pick subjects, courses, topics or difficulty'],
  ['unverified', 'Unchecked questions', "Questions you haven't verified yet"],
]

export function Setup() {
  const { data, setupPreset, setSession, go, rand, now, session, record } = useApp()
  const d = data!
  const [kind, setKind] = useState<ScopeKind>(setupPreset?.kind ?? 'random')
  const [subjects, setSubjects] = useState<SubjectCode[]>([])
  const [courses, setCourses] = useState<string[]>([])
  const [topics, setTopics] = useState<string[]>([])
  const [bloom, setBloom] = useState<'any' | 'lower' | 'higher'>('any')
  const [qtypes, setQtypes] = useState<('image' | 'case')[]>([])
  const [count, setCount] = useState(20)
  const [fixed, setFixed] = useState(false)
  const [mode, setMode] = useState<'tutor' | 'exam'>('tutor')

  const presentSubjects = SUBJECT_CODES.filter((c) => d.bank.some((q) => q.subject === c))
  const allCourses = [...new Set(d.bank.map((q) => q.course).filter(Boolean))].sort()
  const visibleTopics = [...new Set(d.bank.filter((q) => !subjects.length || subjects.includes(q.subject)).map((q) => q.topic))].sort()

  const scope: Scope = kind === 'filter'
    ? { kind, subjects, courses, topics: topics.filter((t) => visibleTopics.includes(t)), bloom: bloom === 'any' ? undefined : bloom, qtypes }
    : { kind }
  const ctx = { schedule: d.schedule, weakTopics: d.weakTopics, now: now(), rand: () => 0.5, hasMedia: (p: string) => d.media.has(p), caseMedia: (id: string) => d.cases.get(id)?.media ?? [] }
  const poolSize = useMemo(() => selectQuestions(d.bank, scope, Number.MAX_SAFE_INTEGER, ctx).length, [JSON.stringify(scope), d])
  const size = Math.min(count, poolSize)

  const toggle = <T,>(xs: T[], x: T, set: (v: T[]) => void) => set(xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x])

  const begin = async () => {
    if (session && !session.practice) {
      const old = (session.cfg.fixed ? abandon : finish)(session.state, session.cfg, now().toISOString())
      await record(old.events)
    }
    const questions = selectQuestions(d.bank, scope, count, { ...ctx, rand })
    if (!questions.length) return
    const cfg = { questions, mode, fixed, secondsPerItem: d.settings.examSeconds, device: d.settings.device, dueIds: new Set(d.due) }
    setSession({ cfg, state: startSession(cfg, rand, Date.now()), practice: false })
    go('quiz')
  }

  return (
    <section class="setup">
      <h2>New session</h2>
      <fieldset class="scopes">
        <legend>What to study</legend>
        {SCOPES.map(([k, label, hint]) => (
          <label key={k} class={kind === k ? 'scope on' : 'scope'}>
            <input type="radio" name="scope" checked={kind === k} onChange={() => setKind(k)} aria-label={label} />
            <span><strong>{label}</strong><small>{hint}</small></span>
          </label>
        ))}
      </fieldset>

      {kind === 'filter' && (
        <div class="filters">
          <fieldset class="chips">
            <legend>Subjects</legend>
            {SUBJECT_CODES.map((c) => (
              <label key={c} class={subjects.includes(c) ? 'chip on' : presentSubjects.includes(c) ? 'chip' : 'chip dim'}>
                <input type="checkbox" checked={subjects.includes(c)} onChange={() => toggle(subjects, c, setSubjects)} aria-label={SUBJECTS[c].name} />
                {SUBJECTS[c].name}
              </label>
            ))}
          </fieldset>
          {allCourses.length > 0 && (
            <fieldset class="chips">
              <legend>Courses</legend>
              {allCourses.map((c) => (
                <label key={c} class={courses.includes(c) ? 'chip on' : 'chip'}>
                  <input type="checkbox" checked={courses.includes(c)} onChange={() => toggle(courses, c, setCourses)} />
                  {c}
                </label>
              ))}
            </fieldset>
          )}
          {visibleTopics.length > 0 && (
            <fieldset class="chips">
              <legend>Topics</legend>
              {visibleTopics.map((t) => (
                <label key={t} class={topics.includes(t) ? 'chip on' : 'chip'}>
                  <input type="checkbox" checked={topics.includes(t)} onChange={() => toggle(topics, t, setTopics)} />
                  {t}
                </label>
              ))}
            </fieldset>
          )}
          <fieldset class="chips">
            <legend>Question type</legend>
            {([['image', 'Image questions'], ['case', 'Case sets']] as const).map(([k, label]) => (
              <label key={k} class={qtypes.includes(k) ? 'chip on' : 'chip'}>
                <input type="checkbox" checked={qtypes.includes(k)} onChange={() => toggle(qtypes, k, setQtypes)} aria-label={label} />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset class="seg">
            <legend>Thinking level</legend>
            {([['any', 'Any'], ['lower', 'Recall'], ['higher', 'Apply and analyze']] as const).map(([k, l]) => (
              <label key={k} class={bloom === k ? 'on' : ''}>
                <input type="radio" name="bloom" checked={bloom === k} onChange={() => setBloom(k)} />
                {l}
              </label>
            ))}
          </fieldset>
        </div>
      )}

      <div class="sizing">
        <label class="field">
          Number of questions
          <input type="number" inputMode="numeric" min={1} max={500} value={count} onInput={(e) => setCount(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
        </label>
        <label class="switch">
          <input type="checkbox" checked={fixed} onChange={() => setFixed(!fixed)} aria-label="Fixed set" />
          <span><strong>Fixed set</strong><small>No ending early. You can pause and come back.</small></span>
        </label>
        <fieldset class="seg">
          <legend>Mode</legend>
          <label class={mode === 'tutor' ? 'on' : ''}>
            <input type="radio" name="mode" checked={mode === 'tutor'} onChange={() => setMode('tutor')} />
            Tutor: explanation after each
          </label>
          <label class={mode === 'exam' ? 'on' : ''}>
            <input type="radio" name="mode" checked={mode === 'exam'} onChange={() => setMode('exam')} />
            Exam: timed, results at the end
          </label>
        </fieldset>
      </div>

      {session && <p class="notice">Starting this ends your paused session. Answers you've given so far are already saved{session.cfg.fixed ? ', and the set counts as abandoned' : ''}.</p>}
      {poolSize === 0
        ? <p class="notice">No questions match — try widening the filter.</p>
        : <p class="muted">{size === count ? `${size} questions ready.` : `Only ${poolSize} match, so this session will have ${size}.`}</p>}
      <div class="row">
        <button class="ghost" onClick={() => go('home')}>Back</button>
        <button class="primary" disabled={poolSize === 0} onClick={() => void begin()}>Start</button>
      </div>
    </section>
  )
}
