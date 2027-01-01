import { fireEvent, screen, within } from '@testing-library/preact'
import { beforeEach, expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'

beforeEach(() => localStorage.clear())

const card = async () => screen.findByRole('region', { name: /today's list/i })

test('the Today card asks how much time you have, then lists what to do', async () => {
  await renderApp()
  const c = await card()
  for (const m of ['20 min', '45 min', '90 min']) expect(within(c).getByRole('button', { name: m })).toBeTruthy()
  fireEvent.click(within(c).getByRole('button', { name: '20 min' }))
  expect(await within(c).findByRole('button', { name: /3 new questions/i })).toBeTruthy()
})

test('a line opens the matching session', async () => {
  await renderApp()
  fireEvent.click(within(await card()).getByRole('button', { name: '45 min' }))
  fireEvent.click(await within(await card()).findByRole('button', { name: /3 new questions/i }))
  expect(await screen.findByText(/question 1 of 3/i)).toBeTruthy()
})

test('a line ticks off once its target is reached after the list was made', async () => {
  const { bank } = await renderApp({
    eventsFor: (b) => b.map((q: any, i: number) => ({ kind: 'attempt', id: `a${i}`, at: new Date(2026, 11, 12, 8, i).toISOString(), device: 'phone', qid: q.id, chosen: q.answer, correct: true, confidence: 'sure', ms: 1000, sessionId: 's', wasDue: false } as any)),
    seed: async () => {
      localStorage.setItem('today-v1', JSON.stringify({ date: '2026-12-12', minutes: 20, lines: [{ kind: 'new', target: 3, minutes: 3 }], base: { reviews: 0, recall: 0, new: 0, lessonsDone: [] } }))
    },
  })
  expect(bank.length).toBe(3)
  const c = await card()
  expect(within(c).getByText(/3 new questions/i).closest('li')!.className).toMatch(/done/)
  expect(within(c).getByText(/all done for today/i)).toBeTruthy()
})

test("yesterday's list is ignored", async () => {
  localStorage.setItem('today-v1', JSON.stringify({ date: '2026-12-11', minutes: 20, lines: [{ kind: 'new', target: 3, minutes: 3 }], base: { reviews: 0, recall: 0, new: 0, lessonsDone: [] } }))
  await renderApp()
  expect(within(await card()).getByRole('button', { name: '20 min' })).toBeTruthy()
})
