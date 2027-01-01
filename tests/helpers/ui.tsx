import 'fake-indexeddb/auto'
import { render } from '@testing-library/preact'
import App from '../../src/app'
import { parseBank } from '../../src/csv/bank'
import type { Event } from '../../src/domain/types'
import { openStore } from '../../src/store/db'
import { fx } from './fx'
import { seq } from './make'

let n = 0
export async function renderApp(opts: { unplanned?: boolean; now?: Date; events?: Event[]; eventsFor?: (bank: any[]) => Event[]; withBank?: boolean; device?: string; settings?: Record<string, unknown>; initialRoute?: any; bankFile?: string; seed?: (store: any) => Promise<void>; github?: any } = {}) {
  const store = await openStore(`ui-${++n}`)
  const bank = parseBank(fx(opts.bankFile ?? 'valid.csv'), 'questions/anat.csv', new Set(), seq(5)).questions
  if (opts.withBank !== false) await store.putQuestions(bank)
  if (opts.seed) await opts.seed(store)
  // Today's plan step is done unless a test is about it.
  if (!opts.unplanned) await store.addEvents([{ kind: 'daytype', id: 'plan-today', at: '2026-12-12T00:00:00.000Z', device: 'phone', date: '2026-12-12', dayType: 'regular' } as Event], false)
  if (opts.events) await store.addEvents(opts.events, false)
  if (opts.eventsFor) await store.addEvents(opts.eventsFor(bank), false)
  await store.setSettings({ device: opts.device ?? 'phone', welcomed: true, ...(opts.settings ?? {}) })
  const now = () => opts.now ?? new Date(2026, 11, 12, 9, 0)
  const utils = render(<App deps={{ store, now, rand: seq(7), makeGitHub: () => opts.github ?? null, initialRoute: opts.initialRoute }} />)
  return { ...utils, store, bank }
}
