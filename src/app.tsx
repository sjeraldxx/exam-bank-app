import { openStore } from './store/db'
import { Ctx, useAppState, type Deps, type Route } from './ui/state'
import { Home } from './ui/Home'
import { Setup } from './ui/Setup'
import { Quiz } from './ui/Quiz'
import { Review } from './ui/Review'
import { Progress } from './ui/Progress'
import { Import } from './ui/Import'
import { Settings } from './ui/Settings'
import { OscePicker } from './ui/OscePicker'
import { OsceStation } from './ui/OsceStation'
import { Welcome } from './ui/Welcome'
import { useEffect, useState } from 'preact/hooks'

const TABS: { route: Route; label: string }[] = [
  { route: 'home', label: 'Study' },
  { route: 'progress', label: 'Progress' },
  { route: 'import', label: 'Add' },
  { route: 'settings', label: 'Settings' },
]

function Shell({ deps }: { deps: Deps }) {
  const app = useAppState(deps)
  const { route, data, go, session } = app
  const inSession = route === 'quiz' || (route === 'osce-station' && !!app.activeStation && app.activeStation.state.stage === 'encounter')
  const tabRoute = ['setup', 'quiz', 'review', 'osce', 'osce-station'].includes(route) ? 'home' : route
  return (
    <Ctx.Provider value={app}>
      <div class="app">
        <header class="topbar">
          <h1>Exam Bank</h1>
          {data && route !== 'settings' && !data.settings.token && (
            <button class="sync-hint" onClick={() => go('settings')}>Not synced: add token</button>
          )}
          {data?.settings.token && route !== 'settings' && data.settings.lastSyncError && (
            <button class="sync-hint warn" onClick={() => go('settings')}>Not synced — tap to fix</button>
          )}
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
              {route === 'import' && <Import />}
              {route === 'settings' && <Settings />}
              {route === 'osce' && <OscePicker />}
              {route === 'osce-station' && <OsceStation />}
            </>
          )}
        </main>
        {!inSession && (
          <nav class="tabbar" aria-label="Sections">
            {TABS.map((t) => (
              <button key={t.route} class={tabRoute === t.route ? 'tab on' : 'tab'} aria-current={tabRoute === t.route ? 'page' : undefined} onClick={() => go(t.route)}>
                {t.label}
              </button>
            ))}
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
