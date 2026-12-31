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
