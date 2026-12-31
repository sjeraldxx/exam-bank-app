import { fireEvent, screen, waitFor } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const findBtn = (name: string | RegExp) => screen.findByRole('button', { name })

function answerCurrent(bank: any[], correct: boolean, conf = /^sure$/i) {
  const stem = screen.getByTestId('stem').textContent!
  const q = bank.find((x) => x.stem === stem)!
  const wanted = correct ? q.options[q.answer] : Object.entries(q.options).find(([l]) => l !== q.answer)![1]
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^[A-E]\\. ${String(wanted).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }))
  click(conf)
  return q
}

test('a mock board block is timed as a whole, scored, and completes the mock with the PLE verdict', async () => {
  const { bank, store } = await renderApp()
  fireEvent.click(await findBtn(/light day/i))
  fireEvent.click(await findBtn(/mock board/i))
  fireEvent.click(screen.getByRole('radio', { name: /^25/ }))
  click(/start mock board/i)
  fireEvent.click(await findBtn(/start anatomy & histology block/i))
  await screen.findByText(/question 1 of 3/i)
  expect(screen.getByLabelText(/time left in this block/i).textContent).toMatch(/^\d+:\d{2}$/)
  answerCurrent(bank, true)
  answerCurrent(bank, true)
  answerCurrent(bank, false)
  click(/finish/i)
  await screen.findByText(/block saved to your mock board: 2\/3/i)
  click(/back to mock board/i)
  await screen.findByText(/finished mocks/i)
  expect(screen.getByText(/would not pass/i)).toBeTruthy()
  const evs = await store.getEvents()
  expect(evs.find((e) => e.kind === 'mockblock')).toMatchObject({ subject: 'ANAT', total: 3, correct: 2 })
})

test('saving exam dates shows a countdown and starts today\'s plan', async () => {
  const { store } = await renderApp()
  fireEvent.click(await findBtn(/light day/i))
  fireEvent.click(await findBtn(/set your exam dates/i))
  fireEvent.input(screen.getByLabelText(/^date$/i), { target: { value: '2027-03-12' } })
  click(/save dates/i)
  await screen.findByText(/comprehensive exam in 90 days/i)
  await waitFor(async () => expect((await store.getEvents()).some((e) => e.kind === 'plan')).toBe(true))
  click(/back/i)
  await screen.findByLabelText(/exam countdown/i)
  expect(screen.getByText(/0\/3 new questions/i)).toBeTruthy()
  fireEvent.click(await findBtn(/start today's plan/i))
  await screen.findByText(/question 1 of 3/i)
})

test('Progress shows board readiness per subject', async () => {
  await renderApp({ initialRoute: 'progress' })
  await screen.findByText(/board readiness/i)
  expect(screen.getByText(/answer some questions in every subject/i)).toBeTruthy()
  expect(screen.getAllByText(/anatomy & histology/i).length).toBeGreaterThan(0)
})

async function startTutor3() {
  const ctx = await renderApp()
  fireEvent.click(await findBtn(/light day/i))
  fireEvent.click(await findBtn(/custom session/i))
  fireEvent.click(screen.getByRole('radio', { name: /random/i }))
  fireEvent.input(screen.getByLabelText(/number of questions/i), { target: { value: '3' } })
  click(/^start/i)
  await screen.findByText(/question 1 of 3/i)
  return ctx
}

test('a missed question can be tagged with a reason and sent to Claude', async () => {
  const { bank, store } = await startTutor3()
  const q = answerCurrent(bank, false)
  fireEvent.click(screen.getByRole('button', { name: /misread the question/i }))
  await waitFor(async () => expect((await store.getEvents()).find((e) => e.kind === 'misstag')).toMatchObject({ qid: q.id, reason: 'misread' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /misread the question/i }).getAttribute('aria-pressed')).toBe('true'))
  click(/ask claude why/i)
  const box = (await screen.findByLabelText(/prompt to copy/i)) as HTMLTextAreaElement
  expect(box.value).toContain(q.stem)
  expect(box.value).toContain('I chose')
})

test('the review offers a recall sheet of the missed questions', async () => {
  const { bank } = await startTutor3()
  const missed = answerCurrent(bank, false)
  click(/next/i); answerCurrent(bank, true); click(/next/i); answerCurrent(bank, true)
  click(/finish/i)
  fireEvent.click(await findBtn(/recall sheet/i))
  await screen.findByText(/recall sheet: this session/i)
  expect(screen.getByText(missed.hook)).toBeTruthy()
  expect(screen.getAllByText(missed.options[missed.answer]).length).toBeGreaterThan(0)
})

test('sure-but-wrong questions can be studied as their own session', async () => {
  const { bank } = await renderApp({ initialRoute: 'setup', eventsFor: (b) => [{ kind: 'attempt', id: 'x1', at: new Date(2026, 11, 11).toISOString(), device: 'p', sessionId: 's', qid: b[0].id, chosen: 'A', correct: false, confidence: 'sure', ms: 1, mode: 'tutor', wasDue: false }] })
  fireEvent.click(await screen.findByRole('radio', { name: /sure but wrong/i }))
  click(/start 1 question/i)
  await screen.findByText(/question 1 of 1/i)
  expect(screen.getByTestId('stem').textContent).toBe(bank[0].stem)
})

test('law questions show when they were checked, and the Bank lists the ones to re-check', async () => {
  await renderApp({ initialRoute: 'bank', bankFile: 'law.csv' })
  await screen.findByText(/law questions/i)
  expect(screen.getByText(/2 questions on philippine laws/i)).toBeTruthy()
  click(/copy re-check list for claude/i)
  const box = (await screen.findByLabelText(/re-check list/i)) as HTMLTextAreaElement
  expect(box.value).toContain('Milk Code')
  expect(box.value).not.toContain('RA 11229, where')
  fireEvent.click(screen.getByRole('button', { name: /open question: under ra 11229/i }))
  await screen.findByText(/law facts checked december 2026/i)
})
