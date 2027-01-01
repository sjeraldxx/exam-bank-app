import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const findBtn = (name: string | RegExp) => screen.findByRole('button', { name })

test('lock-in check-in with a question goal writes a checkin event', async () => {
  const { store } = await renderApp()
  fireEvent.click(await findBtn(/lock in/i))
  fireEvent.input(screen.getByLabelText(/how many questions/i), { target: { value: '2' } })
  click(/set today's goal/i)
  await screen.findByText(/goal: 2 questions/i)
  const evs = await store.getEvents()
  expect(evs.filter((e) => e.kind !== 'daytype')).toEqual([expect.objectContaining({ kind: 'checkin', dayType: 'lockin', date: '2026-12-12', goal: { kind: 'count', n: 2 } })])
})

async function startTutor(opts: { fixed?: boolean } = {}) {
  const ctx = await renderApp()
  fireEvent.click(await findBtn(/light day/i))
  fireEvent.click(await findBtn(/custom session/i))
  fireEvent.click(screen.getByRole('radio', { name: /random/i }))
  fireEvent.input(screen.getByLabelText(/number of questions/i), { target: { value: '3' } })
  if (opts.fixed) fireEvent.click(screen.getByRole('checkbox', { name: /fixed set/i }))
  click(/^start/i)
  await screen.findByText(/question 1 of 3/i)
  return ctx
}

function answerCurrent(bank: any[], correct: boolean) {
  const stem = screen.getByTestId('stem').textContent!
  const q = bank.find((x) => x.stem === stem)!
  const wanted = correct ? q.options[q.answer] : Object.entries(q.options).find(([l]) => l !== q.answer)![1]
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^[A-E]\\. ${String(wanted).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }))
  click(/^sure$/i)
  return q
}

test('a tutor session ends with a review of exactly the missed question and its memory hook', async () => {
  const { bank, store } = await startTutor()
  answerCurrent(bank, true)
  click(/next/i)
  const missed = answerCurrent(bank, false)
  click(/next/i)
  answerCurrent(bank, true)
  click(/finish/i)
  await screen.findByText(/2\/3/)
  const list = screen.getByRole('list', { name: /missed/i })
  expect(within(list).getAllByRole('listitem')).toHaveLength(1)
  expect(within(list).getByText(missed.stem)).toBeTruthy()
  expect(screen.getByText(missed.hook)).toBeTruthy()
  await waitFor(async () => expect((await store.getEvents()).filter((e) => e.kind === 'attempt')).toHaveLength(3))
})

test('a fixed set hides End until the last answer', async () => {
  const { bank } = await startTutor({ fixed: true })
  expect(screen.queryByRole('button', { name: /end session/i })).toBeNull()
  answerCurrent(bank, true); click(/next/i)
  answerCurrent(bank, true); click(/next/i)
  expect(screen.queryByRole('button', { name: /finish/i })).toBeNull()
  answerCurrent(bank, true)
  expect(screen.getByRole('button', { name: /finish/i })).toBeTruthy()
})

test('an empty filter explains what to do instead of starting', async () => {
  await renderApp()
  fireEvent.click(await findBtn(/light day/i))
  fireEvent.click(await findBtn(/custom session/i))
  fireEvent.click(screen.getByRole('radio', { name: /choose topics/i }))
  fireEvent.click(screen.getByRole('checkbox', { name: /pathology/i }))
  expect(screen.getByText('No questions match — try widening the filter.')).toBeTruthy()
  expect((screen.getByRole('button', { name: /^start/i }) as HTMLButtonElement).disabled).toBe(true)
})

test('a paused session comes back after the app restarts, with answers already saved', async () => {
  const { bank, store, unmount } = await startTutor({ fixed: true })
  answerCurrent(bank, true)
  click(/next/i)
  click(/pause/i)
  await screen.findByText(/paused session/i)
  await waitFor(async () => expect((await store.getEvents()).filter((e) => e.kind === 'attempt')).toHaveLength(1))
  unmount()
  const { render } = await import('@testing-library/preact')
  const App = (await import('../../src/app')).default
  render(<App deps={{ store, now: () => new Date(2026, 11, 12, 9), makeGitHub: () => null }} />)
  fireEvent.click(await screen.findByRole('button', { name: /resume session/i }))
  expect(await screen.findByText(/question 2 of 3/i)).toBeTruthy()
})

test('review without a session goes home without a render warning', async () => {
  const { vi } = await import('vitest')
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { renderApp } = await import('../helpers/ui')
  await renderApp({ initialRoute: 'review' } as any)
  expect(await screen.findByText(/what kind of day/i)).toBeTruthy()
  expect(spy.mock.calls.flat().join(' ')).not.toMatch(/while rendering/i)
  spy.mockRestore()
})

test('a session saved by the phase 1 app (old question shape) resumes without crashing', async () => {
  const { renderApp } = await import('../helpers/ui')
  const { parseBank } = await import('../../src/csv/bank')
  const { fx } = await import('../helpers/fx')
  const { startSession } = await import('../../src/session/engine')
  const { seq } = await import('../helpers/make')
  const old = parseBank(fx('valid.csv'), 'questions/anat.csv', new Set()).questions.map(({ case: _c, ...q }) => ({ ...q, media: '' }))
  const cfg: any = { questions: old, mode: 'tutor', fixed: false, secondsPerItem: 60, device: 'phone', dueIds: [] }
  await renderApp({ seed: async (store) => store.setActiveSession({ cfg, state: startSession(cfg, seq(1), 0), practice: false }) })
  fireEvent.click(await screen.findByRole('button', { name: /resume session/i }))
  expect(await screen.findByText(/question 1 of 3/i)).toBeTruthy()
})
