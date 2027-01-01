import { useMemo, useState } from 'preact/hooks'
import { SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { abandon, finish, startSession } from '../session/engine'
import { selectQuestions, type Scope } from '../session/select'
import { useApp } from './state'
import { nextCoverage } from '../stats/examCoverage'
import { Icon } from './Icon'

type ScopeKind = 'coverage' | 'due' | 'weak' | 'random' | 'unverified' | 'overconfident' | 'filter'
const COVERAGE_SCOPE: [ScopeKind, string, string, string] = ['coverage', "This exam's coverage", 'Exam', 'Only topics your next exam covers']
const SCOPES: [ScopeKind, string, string, string][] = [
  ['random', 'Random', 'Random', 'Anything from the whole bank, unseen questions first'],
  ['due', 'Due reviews', 'Due', 'Questions the schedule says to see again now'],
  ['weak', 'Weak spots', 'Weak', 'Topics you keep missing'],
  ['overconfident', 'Sure but wrong', 'Sure but wrong', 'Questions you got wrong while you were sure: the misconceptions most likely to cost you points'],
  ['filter', 'Choose topics', 'Topics', 'Pick subjects, courses, topics or difficulty'],
  ['unverified', 'Unchecked questions', 'Unchecked', "Questions you haven't verified yet"],
]
const EMPTY: Partial<Record<ScopeKind, string>> = {
  due: 'Nothing due right now. Try Random or Weak.',
  weak: 'No weak topics yet. Keep answering and they show up here.',
  unverified: 'Every question is checked.',
  coverage: "None of this exam's topics are in the bank now. Edit what it covers on the exam dates page.",
  overconfident: 'No sure-but-wrong answers right now. Nice calibration.',
}

export function Setup() {
  const { data, setupPreset, setSession, go, rand, now, session, record } = useApp()
  const d = data!
  const cov = nextCoverage(d.events, d.today)
  const scopes = cov ? [COVERAGE_SCOPE, ...SCOPES] : SCOPES
  const [kind, setKind] = useState<ScopeKind>(setupPreset?.kind ?? 'random')
  const [subjects, setSubjects] = useState<SubjectCode[]>([])
  const [courses, setCourses] = useState<string[]>([])
  const [topics, setTopics] = useState<string[]>(setupPreset?.kind === 'filter' ? setupPreset.topics ?? [] : [])
  const [bloom, setBloom] = useState<'any' | 'lower' | 'higher'>('any')
  const [qtypes, setQtypes] = useState<('image' | 'case')[]>([])
  const [count, setCount] = useState(d.settings.defaultSessionSize ?? 20)
  const [fixed, setFixed] = useState(false)
  const [mode, setMode] = useState<'tutor' | 'exam'>('tutor')

  const presentSubjects = SUBJECT_CODES.filter((c) => d.bank.some((q) => q.subject === c))
  const allCourses = [...new Set(d.bank.map((q) => q.course).filter(Boolean))].sort()
  const visibleTopics = [...new Set(d.bank.filter((q) => !subjects.length || subjects.includes(q.subject)).map((q) => q.topic))].sort()

  const scope: Scope = kind === 'coverage' && cov ? { kind, coverage: cov.coverage } : kind === 'filter'
    ? { kind, subjects, courses, topics: topics.filter((t) => visibleTopics.includes(t)), bloom: bloom === 'any' ? undefined : bloom, qtypes }
    : { kind: kind === 'coverage' ? 'random' : kind }
  const ctx = { schedule: d.schedule, weakTopics: d.weakTopics, overconfident: new Set(d.overconfident), now: now(), rand: () => 0.5, hasMedia: (p: string) => d.media.has(p), caseMedia: (id: string) => d.cases.get(id)?.media ?? [] }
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

  const hint = (scopes.find(([k]) => k === kind) ?? SCOPES[0])[3]
  const step = (by: number) => setCount(Math.min(500, Math.max(5, Math.round((count + by) / 5) * 5)))

  return (
    <section class="setup">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => go('home')}><Icon name="back" /></button>
        <h2>New session</h2>
      </div>

      <fieldset class="seg wide">
        <legend>What to study</legend>
        <div class="seg-track">
        {scopes.map(([k, label, short]) => (
          <label key={k} class={kind === k ? 'on' : ''}>
            <input type="radio" name="scope" checked={kind === k} onChange={() => setKind(k)} aria-label={label} />
            {short}
          </label>
        ))}
        </div>
      </fieldset>
      <p class="muted scope-hint">{hint}</p>

      {kind === 'filter' && (
        <div class="filters card">
          <fieldset class="chips">
            <legend>Subjects</legend>
            {SUBJECT_CODES.map((c) => (
              <label key={c} class={subjects.includes(c) ? 'chip on' : presentSubjects.includes(c) ? 'chip' : 'chip dim'}>
                <input type="checkbox" checked={subjects.includes(c)} onChange={() => toggle(subjects, c, setSubjects)} aria-label={SUBJECTS[c].name} />
                {SUBJECTS[c].name}
              </label>
            ))}
          </fieldset>
          {visibleTopics.length > 0 && (
            <details class="picker" open={topics.length > 0}>
              <summary>Topics{topics.length ? ` (${topics.length} chosen)` : ''}</summary>
              <fieldset class="chips">
                <legend class="sr">Topics</legend>
                {visibleTopics.map((t) => (
                  <label key={t} class={topics.includes(t) ? 'chip on' : 'chip'}>
                    <input type="checkbox" checked={topics.includes(t)} onChange={() => toggle(topics, t, setTopics)} />
                    {t}
                  </label>
                ))}
              </fieldset>
            </details>
          )}
          {allCourses.length > 0 && (
            <details class="picker">
              <summary>Courses{courses.length ? ` (${courses.length} chosen)` : ''}</summary>
              <fieldset class="chips">
                <legend class="sr">Courses</legend>
                {allCourses.map((c) => (
                  <label key={c} class={courses.includes(c) ? 'chip on' : 'chip'}>
                    <input type="checkbox" checked={courses.includes(c)} onChange={() => toggle(courses, c, setCourses)} />
                    {c}
                  </label>
                ))}
              </fieldset>
            </details>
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

      <div class="card settings-list">
        <div class="stepper">
          <label for="qcount">Number of questions</label>
          <div class="stepper-ctl">
            <button class="iconbtn" aria-label="Fewer questions" onClick={() => step(-5)}>−</button>
            <input id="qcount" type="number" inputMode="numeric" min={1} max={500} value={count} onInput={(e) => setCount(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
            <button class="iconbtn" aria-label="More questions" onClick={() => step(5)}>+</button>
          </div>
        </div>
        <label class="switch">
          <input type="checkbox" checked={fixed} onChange={() => setFixed(!fixed)} aria-label="Fixed set" />
          <span><strong>Fixed set</strong><small>No ending early. You can pause and come back.</small></span>
        </label>
        <fieldset class="seg wide">
          <legend>Mode</legend>
          <div class="seg-track">
          <label class={mode === 'tutor' ? 'on' : ''}>
            <input type="radio" name="mode" checked={mode === 'tutor'} onChange={() => setMode('tutor')} aria-label="Tutor: explanation after each" />
            Tutor
          </label>
          <label class={mode === 'exam' ? 'on' : ''}>
            <input type="radio" name="mode" checked={mode === 'exam'} onChange={() => setMode('exam')} aria-label="Exam: timed, results at the end" />
            Exam
          </label>
          </div>
        </fieldset>
        <p class="muted scope-hint">{mode === 'tutor' ? 'See the explanation after each answer.' : `Timed (${d.settings.examSeconds} s a question), results at the end.`}</p>
      </div>

      {session && <p class="notice">Starting this ends your paused session. Answers you've given so far are already saved{session.cfg.fixed ? ', and the set counts as abandoned' : ''}.</p>}
      <div class="sticky-cta">
        {poolSize === 0
          ? <p class="notice">{kind === 'filter' ? 'No questions match — try widening the filter.' : EMPTY[kind] ?? 'No questions match — try widening the filter.'}</p>
          : size < count && <p class="muted cta-note">Only {poolSize} match, so this session will have {size}.</p>}
        <button class="btn primary block" disabled={poolSize === 0} onClick={() => void begin()}>
          {poolSize === 0 ? 'Start' : `Start ${size} question${size === 1 ? '' : 's'}`}
        </button>
      </div>
    </section>
  )
}
