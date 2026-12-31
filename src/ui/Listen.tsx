import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { addDays } from '../domain/config'
import type { Question } from '../domain/types'
import { scriptFor, type ListenMode } from '../audio/script'
import { recentMisses } from '../review/recall'
import { shuffled } from '../session/select'
import { Icon } from './Icon'
import { useApp } from './state'

type Source = 'set' | 'misses' | 'due' | 'weak'
const SOURCES: [Source, string, string][] = [['misses', 'Recent misses', 'Misses'], ['due', 'Due reviews', 'Due'], ['weak', 'Weak topics', 'Weak']]
const RATES = [0.85, 1, 1.15] as const
const MAX = 40

export const speechAvailable = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices()
  return voices.find((v) => v.lang === 'en-PH') ?? voices.find((v) => v.lang === 'en-US') ?? voices.find((v) => v.lang.startsWith('en'))
}

export function Listen() {
  const { data, go, recallSet, setRecallSet, rand } = useApp()
  const d = data!
  const [source, setSource] = useState<Source>(recallSet ? 'set' : 'misses')
  const [mode, setMode] = useState<ListenMode>('hooks')
  const [rate, setRate] = useState<number>(1)
  const [playing, setPlaying] = useState(false)
  const [qi, setQi] = useState(0)
  const [ui, setUi] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const run = useRef(0)

  const queue: Question[] = useMemo(() => {
    const byId = new Map(d.bank.map((q) => [q.id, q]))
    const ids = (xs: string[]) => xs.map((id) => byId.get(id)).filter(Boolean) as Question[]
    if (source === 'set' && recallSet) return ids(recallSet.qids).slice(0, MAX)
    if (source === 'misses') return recentMisses(d.bank, d.events, addDays(d.today, -6), d.today).map((x) => x.q).slice(0, MAX)
    if (source === 'due') return ids(d.due).slice(0, MAX)
    return shuffled(d.bank.filter((q) => d.weakTopics.has(q.topic)), rand).slice(0, MAX)
  }, [source, d.events, d.bank])

  const stop = () => {
    run.current++
    if (timer.current) clearTimeout(timer.current)
    if (speechAvailable()) window.speechSynthesis.cancel()
    setPlaying(false)
  }
  useEffect(() => () => stop(), [])
  useEffect(() => { stop(); setQi(0); setUi(0) }, [source, mode])

  // Speak utterance (i, j), then wait its pause and move on; a new run id cancels anything still pending.
  const speak = (i: number, j: number) => {
    const my = run.current
    const q = queue[i]
    if (!q) { setPlaying(false); setQi(0); setUi(0); return }
    const script = scriptFor(q, mode)
    if (j >= script.length) { speak(i + 1, 0); return }
    setQi(i); setUi(j)
    const u = new SpeechSynthesisUtterance(script[j].text)
    u.rate = rate
    const v = pickVoice()
    if (v) { u.voice = v; u.lang = v.lang } else u.lang = 'en-US'
    u.onend = () => {
      if (run.current !== my) return
      timer.current = setTimeout(() => { if (run.current === my) speak(i, j + 1) }, script[j].pauseAfterMs)
    }
    window.speechSynthesis.speak(u)
  }
  const play = (i = qi, j = ui) => { stop(); setPlaying(true); speak(i, j) }
  const jump = (i: number) => { const n = Math.max(0, Math.min(queue.length - 1, i)); if (playing) play(n, 0); else { setQi(n); setUi(0) } }

  const current = queue[qi]
  const back = () => { stop(); setRecallSet(null); go(recallSet ? 'recall' : 'home') }

  return (
    <section class="listen">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={back}><Icon name="back" /></button>
        <h2>Listen</h2>
      </div>
      {!speechAvailable() ? <p class="notice">This browser can't read text aloud. Open the app in Safari on your iPad or iPhone.</p> : (
        <>
          <fieldset class="seg wide">
            <legend>What to play</legend>
            <div class="seg-track">
              {recallSet && <label class={source === 'set' ? 'on' : ''}><input type="radio" name="lsource" checked={source === 'set'} onChange={() => setSource('set')} aria-label={recallSet.title} />Recall sheet</label>}
              {SOURCES.map(([k, l, short]) => (
                <label key={k} class={source === k ? 'on' : ''}><input type="radio" name="lsource" checked={source === k} onChange={() => setSource(k)} aria-label={l} />{short}</label>
              ))}
            </div>
          </fieldset>
          <fieldset class="seg wide">
            <legend>How</legend>
            <div class="seg-track">
              <label class={mode === 'hooks' ? 'on' : ''}><input type="radio" name="lmode" checked={mode === 'hooks'} onChange={() => setMode('hooks')} aria-label="Memory hooks only" />Hooks only</label>
              <label class={mode === 'questions' ? 'on' : ''}><input type="radio" name="lmode" checked={mode === 'questions'} onChange={() => setMode('questions')} aria-label="Questions, then answers" />Full questions</label>
            </div>
          </fieldset>

          {queue.length === 0 ? <p class="muted">Nothing to play here yet. Try another list.</p> : (
            <div class="card player">
              <p class="muted small-note">{qi + 1} of {queue.length}{mode === 'questions' ? ' · a 5-second pause lets you answer in your head' : ''}</p>
              <p class="player-topic">{current?.topic}</p>
              <p class="player-text">{mode === 'hooks' ? (current?.hook || current?.options[current.answer]) : current?.stem}</p>
              <div class="player-ctl">
                <button class="iconbtn" aria-label="Previous" onClick={() => jump(qi - 1)} disabled={qi === 0}><Icon name="back" /></button>
                {playing
                  ? <button class="btn primary" aria-label="Pause" onClick={stop}><Icon name="pause" />Pause</button>
                  : <button class="btn primary" aria-label="Play" onClick={() => play()}><Icon name="play" />Play</button>}
                <button class="iconbtn" aria-label="Next" onClick={() => jump(qi + 1)} disabled={qi >= queue.length - 1}><Icon name="skip" /></button>
              </div>
              <div class="seg rate" role="group" aria-label="Speed">
                {RATES.map((r) => <button key={r} class={rate === r ? 'chip on' : 'chip'} aria-pressed={rate === r} onClick={() => { setRate(r); if (playing) { stop() } }}>{r === 1 ? 'Normal' : r < 1 ? 'Slower' : 'Faster'}</button>)}
              </div>
            </div>
          )}
          <p class="muted small-note">Keep the screen on while listening: iPads and iPhones stop reading when the screen locks. Listening doesn't change your review schedule.</p>
          {queue.length > 0 && (
            <ol class="listen-queue">
              {queue.map((q, i) => <li key={q.id} class={i === qi ? 'on' : ''}><button onClick={() => jump(i)}><span class="lq-n">{i + 1}.</span> {q.topic}: {(q.hook || q.stem).slice(0, 80)}</button></li>)}
            </ol>
          )}
        </>
      )}
    </section>
  )
}
