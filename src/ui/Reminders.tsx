import { useEffect, useMemo, useState } from 'preact/hooks'
import { dayPlan, dueReminders, plannerState, reminderKey } from '../planner/engine'
import { clock, type DayBlock } from '../planner/types'
import { Icon } from './Icon'
import { useApp } from './state'

const ROUTINE_KEY = 'planner-routine-reminders'
const FIRED_KEY = 'planner-fired'
export const routineReminders = () => { try { return localStorage.getItem(ROUTINE_KEY) === '1' } catch { return false } }
export const setRoutineReminders = (on: boolean) => { try { localStorage.setItem(ROUTINE_KEY, on ? '1' : '0') } catch { /* ignore */ } }
function loadFired(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(FIRED_KEY) ?? '[]')) } catch { return new Set() }
}
function saveFired(f: Set<string>) {
  try { localStorage.setItem(FIRED_KEY, JSON.stringify([...f].slice(-200))) } catch { /* ignore */ }
}

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    for (const [i, f] of [880, 660, 880].entries()) {
      const o = ctx.createOscillator(); const g = ctx.createGain()
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.25
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
      o.start(t); o.stop(t + 0.22)
    }
  } catch { /* no sound available */ }
}

export const reminderText = (b: DayBlock, minutes: number) =>
  b.start <= minutes ? `Started at ${clock(b.start)}` : b.start - minutes <= 1 ? `Starting now (${clock(b.start)})` : `In ${b.start - minutes} minutes, at ${clock(b.start)}`

/** While the app is open, reminds you of what's coming up with a banner, a short chime and (if allowed) a notification. */
export function Reminders() {
  const app = useApp()
  const d = app.data!
  const s = useMemo(() => plannerState(d.events), [d.events])
  const [shown, setShown] = useState<{ b: DayBlock; text: string }[]>([])
  useEffect(() => {
    const check = () => {
      const t = app.now()
      const minutes = t.getHours() * 60 + t.getMinutes()
      const fired = loadFired()
      const due = dueReminders(s, dayPlan(s, d.today), minutes, routineReminders(), fired)
      if (!due.length) return
      for (const b of due) fired.add(reminderKey(d.today, b))
      saveFired(fired)
      setShown((cur) => [...cur, ...due.map((b) => ({ b, text: reminderText(b, minutes) }))])
      beep()
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') for (const b of due) new Notification(b.title, { body: reminderText(b, minutes), tag: reminderKey(d.today, b) })
      } catch { /* notifications unavailable */ }
    }
    check()
    const id = setInterval(check, 20000)
    return () => clearInterval(id)
  }, [s, d.today])
  if (!shown.length) return null
  return (
    <div class="reminders" role="alert">
      {shown.map(({ b, text }) => (
        <div key={b.ref} class="reminder">
          <Icon name="clock" />
          <p><strong>{b.title}</strong>{text}</p>
          <button aria-label={`Dismiss reminder for ${b.title}`} onClick={() => setShown(shown.filter((x) => x.b.ref !== b.ref))}><Icon name="close" size={18} /></button>
        </div>
      ))}
    </div>
  )
}
