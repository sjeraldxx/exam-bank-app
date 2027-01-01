import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'

// The test clock is Saturday, Dec 12 2026, 9:00 am — before the 3rd shifting starts.
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const openCalendar = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^calendar$/i }))
  await screen.findByRole('heading', { name: /^calendar$/i })
}
const goToJan4 = async () => {
  fireEvent.click(screen.getByRole('radio', { name: /^month$/i }))
  click(/next month/i)
  fireEvent.click(screen.getByRole('gridcell', { name: /monday.*january 4/i }))
  await screen.findByRole('list', { name: /schedule for monday.*january 4/i })
}

test('the Study page shows what is on now and next', async () => {
  await renderApp()
  const card = await screen.findByRole('region', { name: /today's schedule/i })
  expect(within(card).getByText(/laundry: wash uniforms/i)).toBeTruthy()
  expect(within(card).getByText(/until 10 am/i)).toBeTruthy()
  expect(within(card).getByText(/weekly review: fch2/i)).toBeTruthy()
})

test('the calendar opens on today and reaches the first class day', async () => {
  await renderApp()
  await openCalendar()
  expect(screen.getByText(/3rd shifting starts/i)).toBeTruthy()
  const today = screen.getByRole('list', { name: /schedule for saturday/i })
  expect(within(today).getByText(/laundry: wash uniforms/i)).toBeTruthy()
  await goToJan4()
  expect(screen.getByText('Family & Community Health 2')).toBeTruthy()
  expect(screen.getByText(/week 1 of 8/i)).toBeTruthy()
})

test('marking blocks done, partly done and skipped with a reason', async () => {
  const { store } = await renderApp()
  await openCalendar()
  const row = screen.getByText(/laundry: wash uniforms/i).closest('li')!
  fireEvent.click(within(row).getByRole('button', { name: /^done$/i }))
  await waitFor(() => expect(within(screen.getByText(/laundry: wash uniforms/i).closest('li')!).getByRole('button', { name: /^done$/i }).getAttribute('aria-pressed')).toBe('true'))
  const rev = screen.getByText(/weekly review: fch2/i).closest('li')!
  fireEvent.click(within(rev).getByRole('button', { name: /^skipped$/i }))
  fireEvent.click(await screen.findByRole('button', { name: /ran out of time/i }))
  await screen.findByText(/skipped: ran out of time/i)
  expect(screen.getByLabelText(/progress for this day/i).textContent).toMatch(/1 of \d+ done · 1 skipped/)
  const evs = await store.getEvents()
  expect(evs.filter((e) => e.kind === 'blockstatus')).toEqual(expect.arrayContaining([
    expect.objectContaining({ date: '2026-12-12', ref: 'sat-laundry', status: 'done' }),
    expect.objectContaining({ date: '2026-12-12', ref: 'sat-rev1', status: 'skipped', reason: 'Ran out of time' }),
  ]))
})

test('changing the kind of day swaps the schedule', async () => {
  const { store } = await renderApp()
  await openCalendar()
  await goToJan4()
  fireEvent.click(screen.getByRole('radio', { name: /^rest day$/i }))
  await waitFor(() => expect(screen.queryByText('Family & Community Health 2')).toBeNull())
  expect(screen.getByText(/meals, rest and a short review/i)).toBeTruthy()
  expect((await store.getEvents()).find((e) => e.kind === 'daytype' && e.date === '2027-01-04')).toMatchObject({ date: '2027-01-04', dayType: 'rest' })
})

test('moving a block or taking it off applies to that day only', async () => {
  const { store } = await renderApp()
  await openCalendar()
  await goToJan4()
  fireEvent.click(screen.getByRole('button', { name: /^9:30 pm.*question bank/i, expanded: false }))
  fireEvent.input(screen.getByLabelText(/^start$/i), { target: { value: '21:45' } })
  fireEvent.input(screen.getByLabelText(/^end$/i), { target: { value: '22:15' } })
  click(/save time/i)
  await screen.findByText(/changed today/i)
  fireEvent.click(screen.getByRole('button', { name: /review today: fch2/i, expanded: false }))
  click(/remove from this day/i)
  const skipped = await screen.findByRole('heading', { name: /taken off this day/i })
  expect(within(skipped.closest('div')!).getByText(/review today: fch2/i)).toBeTruthy()
  click(/bring back/i)
  await waitFor(() => expect(screen.queryByRole('heading', { name: /taken off this day/i })).toBeNull())
  const edits = (await store.getEvents()).filter((e) => e.kind === 'blockedit')
  expect(edits).toEqual(expect.arrayContaining([
    expect.objectContaining({ date: '2027-01-04', ref: 'mon-bank', action: 'time', start: '21:45', end: '22:15' }),
    expect.objectContaining({ date: '2027-01-04', ref: 'mon-rev', action: 'restore' }),
  ]))
})

test('the week view lists classes per day and opens a day', async () => {
  await renderApp()
  await openCalendar()
  await goToJan4()
  fireEvent.click(screen.getByRole('radio', { name: /^week$/i }))
  expect(screen.getByText(/week of mon.*jan 4/i)).toBeTruthy()
  expect(within(screen.getByRole('list', { name: /days this week/i })).getByText(/pickleball/i)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /tuesday.*january 5/i }))
  await screen.findByRole('list', { name: /schedule for tuesday.*january 5/i })
  expect(screen.getByText('Pediatrics')).toBeTruthy()
  expect(screen.getByText('Pharmacology')).toBeTruthy()
})

test('a study block offers the anatomy course reviews when some are due', async () => {
  const { parseLesson } = await import('../../src/course/parse')
  const { lessonJson, SVG } = await import('../helpers/course')
  await renderApp({
    seed: async (store: any) => {
      await store.putCourseFile('course/lessons/01.json', { lesson: parseLesson(JSON.stringify(lessonJson()), 'course/lessons/01.json').lesson })
      await store.putCourseFile('course/diagrams/wall.svg', { svg: SVG })
    },
    events: [{ kind: 'lessondone', id: 'ld', at: '2026-12-10T00:00:00.000Z', device: 'phone', lessonId: 'wall-layers' } as any],
  })
  await openCalendar()
  fireEvent.click(screen.getByRole('button', { name: /weekly review: fch2/i, expanded: false }))
  click(/anatomy course review \(4 due\)/i)
  expect(await screen.findByRole('region', { name: /recall 1 of 4/i })).toBeTruthy()
})
