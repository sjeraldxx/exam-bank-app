import { fireEvent, screen, within } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'
import { fx } from '../helpers/fx'
import { att } from '../helpers/make'

const tab = (name: RegExp) => fireEvent.click(within(screen.getByRole('navigation', { name: /sections/i })).getByRole('button', { name }))

test('progress shows the current week range and goal vs done', async () => {
  const { bank } = await renderApp({
    events: [
      { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 8, 7).toISOString(), device: 'p', date: '2026-12-08', dayType: 'lockin', goal: { kind: 'count', n: 2 } },
    ],
  })
  await screen.findByText(/what kind of day/i)
  tab(/^progress$/i)
  expect(await screen.findByText('Dec 7 – Dec 13')).toBeTruthy()
  expect(screen.getByText(/lock-in days kept/i)).toBeTruthy()
  expect(screen.getByText('0/1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Anatomy & Histology/ }))
  expect(screen.getAllByText(bank[0].topic).length).toBeGreaterThan(0)
})

test('importing a plexus csv asks for a subject and previews 3 items with no errors', async () => {
  await renderApp({ withBank: false })
  await screen.findByText(/your bank is empty/i)
  tab(/^bank$/i)
  const input = screen.getByLabelText(/choose a file/i) as HTMLInputElement
  const file = new File([fx('plexus.csv')], 'sample-week.csv', { type: 'text/csv' })
  Object.defineProperty(input, 'files', { value: [file] })
  fireEvent.change(input)
  expect(await screen.findByText(/old plexus format/i)).toBeTruthy()
  fireEvent.change(screen.getByLabelText(/^subject$/i), { target: { value: 'ANAT' } })
  expect(await screen.findByText('3 questions ready, 0 problems')).toBeTruthy()
})

test('settings without a token tells you how to connect', async () => {
  await renderApp()
  await screen.findByText(/what kind of day/i)
  tab(/^settings$/i)
  expect(await screen.findByText('Not synced — add your GitHub token')).toBeTruthy()
  expect(screen.getByLabelText(/github token/i)).toBeTruthy()
  expect(screen.getByLabelText(/device name/i)).toHaveProperty('value', 'phone')
})

test('weak spots can be copied for Claude', async () => {
  await renderApp({
    eventsFor: (bank) => [0, 1, 2].map((i) => att(bank[0].id, new Date(2026, 11, 10, 9 + i).toISOString(), false)),
  })
  await screen.findByText(/what kind of day/i)
  tab(/^progress$/i)
  expect(await screen.findByText(/upper limb nerves/i, { selector: '.weaklist li strong' })).toBeTruthy()
  expect(screen.getByRole('button', { name: /copy weak spots for claude/i })).toBeTruthy()
})

test('importing questions already in the bank flags them as duplicates', async () => {
  await renderApp()
  await screen.findByText(/what kind of day/i)
  tab(/^bank$/i)
  fireEvent.click(await screen.findByRole('radio', { name: 'Add questions' }))
  const input = screen.getByLabelText(/choose a file/i) as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [new File([fx('valid.csv')], 'again.csv', { type: 'text/csv' })] })
  fireEvent.change(input)
  expect(await screen.findByText('0 questions ready, 0 problems')).toBeTruthy()
  expect(screen.getByText(/3 already in your bank/i)).toBeTruthy()
})

test('problems found in a synced csv are shown in settings', async () => {
  await renderApp({ settings: { fileProblems: ['questions/bad.csv row 2 (answer): Answer "F" is not one of the options'] } })
  await screen.findByText(/what kind of day/i)
  tab(/^settings$/i)
  expect(await screen.findByText(/questions\/bad.csv row 2/)).toBeTruthy()
})

test('progress shows OSCE results per ward and stations due for a redo', async () => {
  const { parseStation } = await import('../../src/osce/station')
  const st = parseStation(fx('station-im.json'), 'osce/im/a.json').station!
  await renderApp({
    seed: async (store) => store.replaceStationFile(st.file, st),
    events: [{ kind: 'osce', id: 'o1', at: new Date(2026, 11, 5, 9).toISOString(), device: 'p', stationId: st.id, ward: 'IM', type: 'history', mode: 'app', items: {}, score: 0.55, criticalMissed: ['ecg'], global: 2, secondsUsed: 400 } as any],
  })
  await screen.findByText(/what kind of day/i)
  expect(screen.getByText(/1 OSCE station due for a redo/i)).toBeTruthy()
  tab(/^progress$/i)
  const sec = await screen.findByRole('region', { name: /osce/i })
  expect(within(sec).getByText('Internal Medicine')).toBeTruthy()
  expect(within(sec).getByText('1/1 done, average 55%, 1 critical miss')).toBeTruthy()
  expect(within(sec).getByRole('button', { name: new RegExp(`redo ${st.title}`, 'i') })).toBeTruthy()
})
