import { createContext } from 'preact'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { localDate } from '../domain/config'
import type { Case, Credit } from '../csv/cases'
import type { CheckinEvent, Event, Question, Station, SubjectCode } from '../domain/types'
import { verifiedOverlay } from '../events/log'
import { currentName } from '../personal/profile'
import type { Scope } from '../session/select'
import type { SessionConfig, SessionState } from '../session/engine'
import type { OsceState } from '../osce/engine'
import { buildSchedule, dueIds, type CardState } from '../srs/scheduler'
import { confusionPairs, topicStatuses, type TopicInfo } from '../stats/coverage'
import { overconfident } from '../stats/calibration'
import { normalizeQuestion, type Settings, type Store } from '../store/db'
import { GitHub } from '../sync/github'
import type { Lesson } from '../course/types'
import type { DrugCard, RxCase } from '../rx/types'
import { dueRx, rxSchedule } from '../rx/grade'
import { dueRecall, lessonProgress, recallSchedule } from '../course/progress'
import { needsFullSync, sync } from '../sync/sync'

export interface Deps {
  store: Store
  now?: () => Date
  rand?: () => number
  makeGitHub?: (s: Settings) => GitHub | null
  initialRoute?: Route
}

export type Route = 'home' | 'setup' | 'quiz' | 'review' | 'progress' | 'import' | 'bank' | 'settings' | 'osce' | 'osce-station' | 'mock' | 'plan' | 'recall' | 'listen' | 'notes' | 'note' | 'calendar' | 'course' | 'lesson' | 'courserecall' | 'prescribe' | 'rxcase'

export interface Data {
  bank: Question[]
  events: Event[]
  settings: Settings
  schedule: Map<string, CardState>
  due: string[]
  statuses: Map<string, TopicInfo>
  weakTopics: Set<string>
  pairs: { a: string; b: string; count: number }[]
  todayCheckin?: CheckinEvent
  today: string
  cases: Map<string, Case>
  credits: Map<string, Credit>
  /** Image paths stored on this device. */
  media: Set<string>
  stations: Station[]
  /** The owner's name, from the synced profile events. */
  name?: string
  /** Questions last answered wrong while sure. */
  overconfident: string[]
  /** Synced course lessons, diagram SVGs by id, and the recall items due now. */
  lessons: Lesson[]
  svgs: Map<string, string>
  recallDue: string[]
  /** Prescribe cases and drug cards, and the cases due now (then never-done cases). */
  rxCases: RxCase[]
  drugs: Map<string, DrugCard>
  rxDue: RxCase[]
}

export interface ActiveSession { cfg: SessionConfig; state: SessionState; practice: boolean }
export interface ActiveStation { stationId: string; state: OsceState }

export interface AppCtx {
  data: Data | null
  now: () => Date
  rand: () => number
  route: Route
  go: (r: Route) => void
  record: (evs: Event[]) => Promise<void>
  refresh: () => Promise<void>
  syncNow: (opts?: { full?: boolean }) => Promise<string | null>
  syncing: boolean
  saveSettings: (p: Partial<Settings>) => Promise<void>
  github: () => GitHub | null
  session: ActiveSession | null
  setSession: (s: ActiveSession | null) => void
  review: ActiveSession | null
  setReview: (s: ActiveSession | null) => void
  setupPreset: Scope | null
  setSetupPreset: (s: Scope | null) => void
  store: Store
  activeStation: ActiveStation | null
  setActiveStation: (s: ActiveStation | null) => void
  openStation: string | null
  setOpenStation: (id: string | null) => void
  /** Questions handed to the recall sheet or the listen screen (null = pick a date range there). */
  recallSet: RecallSet | null
  setRecallSet: (s: RecallSet | null) => void
  /** Folder shown in Notes, and the note open in the reader. */
  notesFolder: string
  setNotesFolder: (f: string) => void
  openNote: OpenNote | null
  setOpenNote: (n: OpenNote | null) => void
  /** Show only notes tagged with this subject (set from Progress). */
  notesSubject: SubjectCode | null
  setNotesSubject: (s: SubjectCode | null) => void
  /** The lesson open in the player, or the recall items being reviewed. */
  courseNav: CourseNav
  setCourseNav: (n: CourseNav) => void
  /** The Prescribe case open in the player. */
  rxCaseId: string | null
  setRxCaseId: (id: string | null) => void
}
export interface CourseNav { lessonId?: string; recall?: string[]; course?: import('../course/types').CourseId }
export interface RecallSet { title: string; qids: string[] }
/** A note to open, optionally at a page with a search to highlight. */
export interface OpenNote { path: string; sha: string; page?: number; query?: string; /** Where the back button returns (a question it was opened from). */ back?: 'quiz' | 'bank' }

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx)
export const useApp = () => useContext(Ctx)

export const defaultGitHub = (s: Settings) => (s.token ? new GitHub(s.token, s.owner, s.repo) : null)

export function guessDevice(): string {
  if (typeof navigator === 'undefined') return 'device'
  const ua = navigator.userAgent
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ipad'
  if (/iPhone/.test(ua)) return 'iphone'
  return 'browser'
}

interface Extra { cases: Case[]; credits: Map<string, Credit>; media: Set<string>; stations: Station[]; lessons: Lesson[]; svgs: Map<string, string>; rxCases?: RxCase[]; drugs?: DrugCard[] }

function derive(bank: Question[], events: Event[], settings: Settings, now: Date, extra: Extra): Data {
  const overlay = verifiedOverlay(events)
  const b = bank.map((q) => (overlay.has(q.id) ? { ...q, verified: overlay.get(q.id)! } : q))
  const known = new Set(b.map((q) => q.id))
  const schedule = buildSchedule(events)
  const statuses = topicStatuses(b, events, now)
  const today = localDate(now)
  let todayCheckin: CheckinEvent | undefined
  for (const e of events) if (e.kind === 'checkin' && e.date === today) todayCheckin = e
  return {
    bank: b,
    events,
    settings,
    schedule,
    due: dueIds(schedule, now).filter((id) => known.has(id)),
    statuses,
    weakTopics: new Set([...statuses].filter(([, s]) => s.status === 'weak').map(([t]) => t)),
    pairs: confusionPairs(b, events),
    todayCheckin,
    today,
    cases: new Map(extra.cases.map((c) => [c.id, c])),
    credits: extra.credits,
    media: extra.media,
    stations: extra.stations,
    name: currentName(events),
    overconfident: overconfident(events, b),
    lessons: extra.lessons,
    svgs: extra.svgs,
    recallDue: dueRecall(recallSchedule(events), now, extra.lessons, lessonProgress(events).done),
    rxCases: extra.rxCases ?? [],
    drugs: new Map((extra.drugs ?? []).map((d) => [d.id, d])),
    rxDue: dueRx(rxSchedule(events), now, [...(extra.rxCases ?? [])].sort((a, b) => a.condition.localeCompare(b.condition) || a.id.localeCompare(b.id))),
  }
}

export function useAppState(deps: Deps): AppCtx {
  const now = deps.now ?? (() => new Date())
  const rand = deps.rand ?? Math.random
  const makeGitHub = deps.makeGitHub ?? defaultGitHub
  const [data, setData] = useState<Data | null>(null)
  const [route, setRoute] = useState<Route>(deps.initialRoute ?? 'home')
  const [syncing, setSyncing] = useState(false)
  const [session, setSession] = useState<ActiveSession | null>(null)
  const [review, setReview] = useState<ActiveSession | null>(null)
  const [setupPreset, setSetupPreset] = useState<Scope | null>(null)
  const [activeStation, setActiveStationRaw] = useState<ActiveStation | null>(null)
  const [openStation, setOpenStation] = useState<string | null>(null)
  const [recallSet, setRecallSet] = useState<RecallSet | null>(null)
  const [notesFolder, setNotesFolder] = useState('notes')
  const [openNote, setOpenNote] = useState<OpenNote | null>(null)
  const [notesSubject, setNotesSubject] = useState<SubjectCode | null>(null)
  const [courseNav, setCourseNav] = useState<CourseNav>({})
  const [rxCaseId, setRxCaseId] = useState<string | null>(null)
  const settingsRef = useRef<Settings | null>(null)

  const refresh = useCallback(async () => {
    const [bank, events, settings, cases, credits, mediaIdx, stations, course] = await Promise.all([
      deps.store.getQuestions(), deps.store.getEvents(), deps.store.getSettings(),
      deps.store.getCases(), deps.store.getCredits(), deps.store.mediaIndex(), deps.store.getStations(), deps.store.getCourse(),
    ])
    if (!settings.device) {
      settings.device = guessDevice()
      await deps.store.setSettings({ device: settings.device })
    }
    settingsRef.current = settings
    setData(derive(bank, events, settings, now(), { cases, credits, media: new Set(mediaIdx.keys()), stations, lessons: course.lessons, svgs: course.svgs, rxCases: course.rxCases, drugs: course.drugs }))
  }, [deps.store])

  const github = useCallback(() => (settingsRef.current ? makeGitHub(settingsRef.current) : null), [])

  // One sync at a time: launch, the 'online' event and the post-answer debounce can all fire together.
  const inflight = useRef<Promise<string | null> | null>(null)
  const syncNow = useCallback((opts: { full?: boolean } = {}): Promise<string | null> => {
    if (inflight.current) return inflight.current
    const gh = github()
    if (!gh) return Promise.resolve('Not synced — add your GitHub token in Settings.')
    setSyncing(true)
    inflight.current = (async () => {
      try {
        const full = opts.full ?? true
        await sync(deps.store, gh, now(), { full: full || needsFullSync(settingsRef.current?.lastFullSync, now()) })
        return null
      } catch (e) {
        return (e as Error).message
      } finally {
        await refresh()
        setSyncing(false)
        inflight.current = null
      }
    })()
    return inflight.current
  }, [refresh, github])

  // The active session is saved on every change so iOS closing the app doesn't lose it.
  const setSessionPersist = useCallback((s: ActiveSession | null) => {
    setSession(s)
    void deps.store.setActiveSession(s ? { ...s, cfg: { ...s.cfg, dueIds: [...s.cfg.dueIds] } } : null)
  }, [deps.store])

  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const record = useCallback(async (evs: Event[]) => {
    await deps.store.addEvents(evs, true)
    await refresh()
    if (syncTimer.current) clearTimeout(syncTimer.current)
    // Answers are grouped: upload 30 s after the last one; a full pull happens at most every 10 minutes.
    syncTimer.current = setTimeout(() => void syncNow({ full: false }), 30_000)
  }, [refresh, syncNow])

  const saveSettings = useCallback(async (p: Partial<Settings>) => {
    await deps.store.setSettings(p)
    await refresh()
  }, [refresh])

  const setActiveStation = useCallback((s: ActiveStation | null) => {
    setActiveStationRaw(s)
    void deps.store.setActiveStation(s)
  }, [deps.store])

  useEffect(() => {
    void deps.store.getActiveStation().then((saved: any) => {
      if (saved?.stationId && saved?.state) setActiveStationRaw(saved)
    })
    void deps.store.getActiveSession().then((saved: any) => {
      if (saved?.cfg && saved?.state) setSession({ ...saved, cfg: { ...saved.cfg, questions: (saved.cfg.questions ?? []).map(normalizeQuestion), dueIds: new Set(saved.cfg.dueIds ?? []) } })
    })
    void refresh().then(() => {
      if (settingsRef.current?.token && typeof navigator !== 'undefined' && navigator.onLine !== false) void syncNow()
    })
    const onOnline = () => void syncNow()
    window.addEventListener('online', onOnline)
    // Coming back to the app (for example the next morning) reloads, so "today" moves to the new day.
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('online', onOnline)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const go = useCallback((r: Route) => {
    setRoute(r)
    if (typeof window !== 'undefined') window.scrollTo?.(0, 0)
  }, [])

  return useMemo(
    () => ({
      data, now, rand, route, go, record, refresh, syncNow, syncing, saveSettings, github,
      session, setSession: setSessionPersist, review, setReview, setupPreset, setSetupPreset, store: deps.store,
      activeStation, setActiveStation, openStation, setOpenStation, recallSet, setRecallSet, notesFolder, setNotesFolder, openNote, setOpenNote, notesSubject, setNotesSubject, courseNav, setCourseNav, rxCaseId, setRxCaseId,
    }),
    [data, route, syncing, session, review, setupPreset, activeStation, openStation, recallSet, notesFolder, openNote, notesSubject, courseNav, rxCaseId],
  )
}
