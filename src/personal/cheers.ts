import { localDate, parseLocalDate } from '../domain/config'
import type { Event } from '../domain/types'
import { displayName, seedIndex } from './greeting'

export type CheerTone = 'celebrate' | 'steady' | 'encourage' | 'milestone' | 'welcome'
export interface Cheer { title: string; body: string; tone: CheerTone }
type Variant = { title: string; body: string }

// {name} → ", Name" (or "") ; {first} → "Name" (or "Doc").
export const CHEER_VARIANTS: Record<CheerTone | 'first' | 'goal', Variant[]> = {
  celebrate: [
    { title: 'Excellent work{name}!', body: 'That score shows real mastery. Keep this pace.' },
    { title: 'Ang galing{name}!', body: 'You owned that session. Your future patients are lucky.' },
    { title: 'Outstanding!', body: 'Strong accuracy, {first}. These topics are becoming yours.' },
    { title: 'Nailed it{name}!', body: 'That’s board-exam form. Give yourself a moment to feel it.' },
  ],
  steady: [
    { title: 'Solid session{name}', body: 'Good progress. Skim the explanations for the ones you missed and they’ll stick.' },
    { title: 'Steady progress', body: 'You’re building it, {first}. The questions you missed will come back for review.' },
    { title: 'Padayon{name}!', body: 'More right than wrong, and every miss is now on your review list.' },
  ],
  encourage: [
    { title: 'You showed up{name}', body: 'Tough set. Read the explanations now; this is exactly how learning happens.' },
    { title: 'Good effort, {first}', body: 'These were hard ones. They’ll come back for review until they feel easy.' },
    { title: 'Every miss is a lesson', body: 'Look over the explanations, then try your weak spots again tomorrow. Kaya nimo ni!' },
  ],
  milestone: [
    { title: '{streak}-day streak{name}!', body: 'Consistency is the secret, and you’re living it.' },
    { title: '{streak} days in a row!', body: 'Keep the fire going, {first}. Even a light session counts.' },
  ],
  welcome: [
    { title: 'Welcome back{name}!', body: 'Let’s pick up where you left off. One session gets you rolling again.' },
    { title: 'Good to see you{name}', body: 'No catching up needed. Start with today and build from here.' },
  ],
  first: [
    { title: 'Ready when you are{name}', body: 'First session of the day. Start with what’s due.' },
    { title: 'New day, fresh start', body: 'A few questions now make the rest of the day easier, {first}.' },
  ],
  goal: [
    { title: 'Goal reached{name}!', body: 'You kept today’s promise to yourself. Anything more is a bonus.' },
    { title: 'Today’s goal: done!', body: 'Well done, {first}. Rest easy or keep the momentum going.' },
  ],
}
export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100]

function fill(v: Variant, tone: CheerTone, name?: string, vars: Record<string, string> = {}): Cheer {
  const n = displayName(name)
  const sub = (s: string) => s.replace('{name}', n ? `, ${n}` : '').replace('{first}', n ?? 'Doc')
    .replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')
  return { title: sub(v.title), body: sub(v.body), tone }
}
const pick = (list: Variant[], seed: number) => list[seedIndex(`v${seed}`, list.length)]

export function sessionCheer(correct: number, total: number, name?: string, seed = 0): Cheer {
  const pct = total ? correct / total : 0
  const tone: CheerTone = pct >= 0.85 ? 'celebrate' : pct >= 0.6 ? 'steady' : 'encourage'
  return fill(pick(CHEER_VARIANTS[tone], seed), tone, name)
}

export function goalCheer(name?: string, seed = 0): Cheer {
  return fill(pick(CHEER_VARIANTS.goal, seed), 'celebrate', name)
}

export interface StartCtx { name?: string; today: string; lastActiveDay?: string; streak: number; firstToday: boolean }
export function startCheer(c: StartCtx): Cheer | null {
  if (!c.firstToday) return null
  if (c.lastActiveDay) {
    const gap = Math.round((parseLocalDate(c.today).getTime() - parseLocalDate(c.lastActiveDay).getTime()) / 86400000)
    if (gap >= 3) return fill(pick(CHEER_VARIANTS.welcome, gap), 'welcome', c.name) // 2+ full days away
  }
  if (STREAK_MILESTONES.includes(c.streak)) return fill(pick(CHEER_VARIANTS.milestone, c.streak), 'milestone', c.name, { streak: String(c.streak) })
  return fill(pick(CHEER_VARIANTS.first, c.today.length + c.streak), 'steady', c.name)
}

/** A new record for most questions answered in one day (needs earlier days to compare against). */
export function personalBest(events: Event[], today: string, name?: string): Cheer | null {
  const perDay = new Map<string, number>()
  for (const e of events) if (e.kind === 'attempt') { const d = localDate(new Date(e.at)); perDay.set(d, (perDay.get(d) ?? 0) + 1) }
  const todayN = perDay.get(today) ?? 0
  const earlier = [...perDay].filter(([d]) => d < today).map(([, n]) => n)
  if (!earlier.length || todayN <= Math.max(...earlier)) return null
  return fill({ title: 'New personal best{name}!', body: `${todayN} questions today, your most ever. Ang galing!` }, 'celebrate', name)
}
