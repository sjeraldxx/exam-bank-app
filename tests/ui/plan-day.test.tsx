import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { beforeEach, expect, test } from 'vitest'
import type { Event } from '../../src/domain/types'
import { renderApp } from '../helpers/ui'

// Test clock: Saturday, Dec 12 2026, 9:00 am.
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const item = (e: Record<string, unknown>): Event => ({ kind: 'calitem', id: `i-${e.itemId}`, at: '2026-12-10T00:00:00.000Z', device: 'phone', itemKind: 'event', ...e }) as Event
beforeEach(() => localStorage.clear())

test('the first open of the day asks what kind of day it is, then the study goal', async () => {
  const { store } = await renderApp({ unplanned: true })
  const card = await screen.findByRole('region', { name: /plan your day/i })
  expect(within(card).getByText(/is it a class day today\?/i)).toBeTruthy()
  expect(screen.queryByRole('button', { name: /light day/i })).toBeNull()
  fireEvent.click(within(card).getByRole('button', { name: /no classes/i }))
  await screen.findByRole('region', { name: /normal day: here's your day/i })
  expect(screen.getByRole('list', { name: /the rest of today/i }).textContent).toMatch(/question bank/i)
  click(/usual routine, let's go/i)
  await screen.findByRole('button', { name: /light day/i })
  expect((await store.getEvents()).find((e) => e.kind === 'daytype')).toMatchObject({ date: '2026-12-12', dayType: 'normal' })
  expect(screen.getByRole('region', { name: /today's schedule/i })).toBeTruthy()
})

test('fitting something into the morning plan moves study blocks after a preview', async () => {
  const { store } = await renderApp({ unplanned: true })
  fireEvent.click(await screen.findByRole('button', { name: /class day/i }))
  click(/add something/i)
  const form = screen.getByRole('form', { name: /add an activity/i })
  expect(within(form).queryByLabelText(/^day$/i)).toBeNull()
  fireEvent.input(within(form).getByLabelText(/what is it/i), { target: { value: 'Buy lab gown' } })
  fireEvent.input(within(form).getByLabelText(/^from$/i), { target: { value: '10:00' } })
  fireEvent.input(within(form).getByLabelText(/^to$/i), { target: { value: '11:00' } })
  fireEvent.click(within(form).getByRole('radio', { name: /errand or chore/i }))
  click(/add to the day/i)
  const room = await screen.findByRole('group', { name: /make room/i })
  expect(within(room).getByText(/weekly review: fch2/i)).toBeTruthy()
  click(/add and move these/i)
  await screen.findByText(/added for today: buy lab gown/i)
  click(/usual routine, let's go/i)
  const evs = await store.getEvents()
  expect(evs.find((e) => e.kind === 'calitem')).toMatchObject({ date: '2026-12-12', title: 'Buy lab gown', start: '10:00', end: '11:00', category: 'chore', alert: 10 })
  expect(evs.find((e) => e.kind === 'blockedit' && e.ref === 'sat-rev1')).toMatchObject({ action: 'time', start: '13:00', end: '15:00' })
})

test('an activity added for a future day shows up in that day and can be deleted', async () => {
  const { store } = await renderApp()
  fireEvent.click(await screen.findByRole('button', { name: /^calendar$/i }))
  await screen.findByRole('heading', { name: /^calendar$/i })
  click(/^add an activity$/i)
  const form = screen.getByRole('form', { name: /add an activity/i })
  fireEvent.input(within(form).getByLabelText(/what is it/i), { target: { value: 'Dentist' } })
  fireEvent.input(within(form).getByLabelText(/^day$/i), { target: { value: '2026-12-15' } })
  fireEvent.input(within(form).getByLabelText(/^from$/i), { target: { value: '15:00' } })
  fireEvent.input(within(form).getByLabelText(/^to$/i), { target: { value: '16:00' } })
  fireEvent.change(within(form).getByLabelText(/remind me/i), { target: { value: '4' } })
  click(/add to the day/i)
  const room = await screen.findByRole('group', { name: /make room/i })
  expect(within(room).getByText(/overlaps pharmacology \(2 pm\)/i)).toBeTruthy()
  click(/^add anyway$|add, move nothing/i)
  await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/added “dentist” to tue.*dec 15.*remind you/i))
  for (let i = 0; i < 3; i++) click(/next day/i)
  const day = await screen.findByRole('list', { name: /schedule for tuesday.*december 15/i })
  fireEvent.click(within(day).getByRole('button', { name: /dentist/i, expanded: false }))
  click(/delete activity/i)
  await waitFor(() => expect(screen.queryByText('Dentist')).toBeNull())
  const items = (await store.getEvents()).filter((e) => e.kind === 'calitem')
  expect(items[0]).toMatchObject({ date: '2026-12-15', alert: 60 })
  expect(items.at(-1)).toMatchObject({ deleted: true })
})

test('on the day itself, activities added ahead are shown as a reminder', async () => {
  await renderApp({ events: [item({ itemId: 'a', date: '2026-12-12', title: 'Pay boarding house rent', start: '14:00', end: '14:30', category: 'chore' })], unplanned: true })
  const card = await screen.findByRole('region', { name: /plan your day/i })
  expect(within(card).getByText(/don't forget/i).closest('p')!.textContent).toMatch(/pay boarding house rent at 2 pm/i)
})

test('a reminder banner appears shortly before an activity', async () => {
  await renderApp({ events: [item({ itemId: 'b', date: '2026-12-12', title: 'Call Mama', start: '09:10', end: '09:30', category: 'leisure', alert: 10 })] })
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toMatch(/call mama.*in 10 minutes, at 9:10 am/i)
  fireEvent.click(within(alert).getByRole('button', { name: /dismiss reminder for call mama/i }))
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})

test('in the evening the Study page offers to plan tomorrow', async () => {
  const { store } = await renderApp({ now: new Date(2026, 11, 12, 19, 30) })
  const card = await screen.findByRole('region', { name: /plan tomorrow tonight/i })
  expect(within(card).getByText(/sunday, december 13/i, { exact: false })).toBeTruthy()
  fireEvent.click(within(card).getByRole('button', { name: /rest day/i }))
  click(/save plan for tomorrow/i)
  await screen.findByText(/tomorrow is planned: rest day/i)
  expect((await store.getEvents()).find((e) => e.kind === 'daytype' && e.date === '2026-12-13')).toMatchObject({ dayType: 'rest' })
})
