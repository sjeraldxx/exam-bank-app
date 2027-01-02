import { openStore } from './store/db'
import { Ctx, useAppState, type Deps, type Route } from './ui/state'
import { Home } from './ui/Home'
import { Setup } from './ui/Setup'
import { Quiz } from './ui/Quiz'
import { Review } from './ui/Review'
import { Progress } from './ui/Progress'
import { Bank } from './ui/Bank'
import { Icon, type IconName } from './ui/Icon'
import { Settings } from './ui/Settings'
import { OscePicker } from './ui/OscePicker'
import { OsceStation } from './ui/OsceStation'
import { Welcome } from './ui/Welcome'
import { Mock } from './ui/Mock'
import { Prescribe, RxCasePlayer } from './ui/Prescribe'
import { Plan } from './ui/Plan'
import { Recall } from './ui/Recall'
import { Listen } from './ui/Listen'
import { Notes } from './ui/Notes'
import { NoteReader } from './ui/NoteReader'
import { Calendar } from './ui/Calendar'
import { Course, CourseRecall, LessonPlayer } from './ui/Course'
import { Reminders } from './ui/Reminders'
import { RAIL_QUERY, useMedia } from './ui/useMedia'
import { useEffect, useState } from 'preact/hooks'

const TABS: { route: Route; label: string; icon: IconName }[] = [
  { route: 'home', label: 'Study', icon: 'study' },
  { route: 'calendar', label: 'Calendar', icon: 'calendar' },
  { route: 'progress', label: 'Progress', icon: 'progress' },
  { route: 'notes', label: 'Notes', icon: 'notes' },
  { route: 'bank', label: 'Bank', icon: 'bank' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
]

function Shell({ deps }: { deps: Deps }) {
  const app = useAppState(deps)
  const { route, data, go, session } = app
  const rail = useMedia(RAIL_QUERY)
  const inSession = route === 'quiz' || route === 'note' || route === 'lesson' || route === 'courserecall' || route === 'rxcase' || (route === 'osce-station' && !!app.activeStation && app.activeStation.state.stage === 'encounter')
  const navShown = !inSession && !(data && !data.settings.welcomed && !data.name)
  const pills = (
    <>
          {data && route !== 'settings' && !data.settings.token && (
        <button class="sync-pill" onClick={() => go('settings')}><Icon name="sync" size={16} />Not synced: add token</button>
      )}
      {data?.settings.token && route !== 'settings' && data.settings.lastSyncError && (
        <button class="sync-pill warn" onClick={() => go('settings')}><Icon name="sync" size={16} />Not synced — tap to fix</button>
      )}
      {data?.settings.token && !data.settings.lastSyncError && route === 'home' && (
        <span class={app.syncing ? 'sync-pill quiet spin' : 'sync-pill quiet'}><Icon name="sync" size={16} />{app.syncing ? 'Syncing…' : 'Synced'}</span>
      )}
    </>
  )
  const tabRoute = ['setup', 'quiz', 'review', 'osce', 'osce-station', 'mock', 'plan', 'recall', 'listen', 'course', 'lesson', 'courserecall', 'prescribe', 'rxcase'].includes(route) ? 'home' : route === 'import' ? 'bank' : route
  return (
    <Ctx.Provider value={app}>
      <div class={rail && navShown ? 'app has-rail' : 'app'}>
        <header class="topbar">
          <h1 class="brand">Exam Bank</h1>
          {!rail && pills}
        </header>
        <main class="page">
          {!data ? <p class="muted">Opening your bank…</p> : !data.settings.welcomed && !data.name ? <Welcome /> : (
            <>
              {route === 'home' && <Home />}
              {route === 'setup' && <Setup />}
              {route === 'quiz' && session && <Quiz />}
              {route === 'quiz' && !session && <Home />}
              {route === 'review' && <Review />}
              {route === 'progress' && <Progress />}
              {(route === 'import' || route === 'bank') && <Bank />}
              {route === 'settings' && <Settings />}
              {route === 'osce' && <OscePicker />}
              {route === 'osce-station' && <OsceStation />}
              {route === 'mock' && <Mock />}
              {route === 'plan' && <Plan />}
              {route === 'recall' && <Recall />}
              {route === 'listen' && <Listen />}
              {route === 'notes' && <Notes />}
              {route === 'note' && <NoteReader />}
              {route === 'calendar' && <Calendar />}
              {route === 'course' && <Course />}
              {route === 'lesson' && <LessonPlayer />}
              {route === 'courserecall' && <CourseRecall />}
              {route === 'prescribe' && <Prescribe />}
              {route === 'rxcase' && <RxCasePlayer key={app.rxCaseId ?? ''} />}
            </>
          )}
        </main>
        {data && data.settings.welcomed && <Reminders />}
        {navShown && (
          <nav class="tabbar" aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.route} aria-label={t.label} class={tabRoute === t.route ? 'tab on' : 'tab'} aria-current={tabRoute === t.route ? 'page' : undefined} onClick={() => go(t.route)}>
                <Icon name={t.icon} size={22} />
                <span>{t.label}</span>
              </button>
            ))}
            {rail && <div class="rail-foot">{pills}</div>}
          </nav>
        )}
      </div>
    </Ctx.Provider>
  )
}

export default function App({ deps }: { deps?: Deps }) {
  const [resolved, setResolved] = useState<Deps | null>(deps ?? null)
  useEffect(() => {
    if (!deps) void openStore().then((store) => setResolved({ store }))
  }, [])
  if (!resolved) {
    return (
      <div class="app">
        <header class="topbar"><h1>Exam Bank</h1></header>
      </div>
    )
  }
  return <Shell deps={resolved} />
}
