import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { expect, test, vi } from 'vitest'
import { parseStation } from '../../src/osce/station'
import { fx } from '../helpers/fx'
import { renderApp } from '../helpers/ui'

const station = parseStation(fx('station-im.json'), 'osce/im/im-chest-pain-01.json').station!
const ob = { ...station, id: 'ob-test-01', ward: 'OB' as const, title: 'Bleeding in pregnancy', file: 'osce/ob/ob-test-01.json' }
const seed = async (store: any) => {
  await store.replaceStationFile(station.file, station)
  await store.replaceStationFile(ob.file, ob)
}
const openPicker = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /light day/i }))
  fireEvent.click(await screen.findByRole('button', { name: /practice an osce station/i }))
}
const say = (text: string) => {
  fireEvent.input(screen.getByLabelText(/your question or action/i), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: /^send$/i }))
}

test('the picker filters stations by ward', async () => {
  await renderApp({ seed })
  await openPicker()
  expect(screen.getByText(station.title)).toBeTruthy()
  fireEvent.click(screen.getByRole('radio', { name: /^ob-gyn$/i }))
  expect(screen.queryByText(station.title)).toBeNull()
  expect(screen.getByText('Bleeding in pregnancy')).toBeTruthy()
})

async function startStation() {
  const ctx = await renderApp({ seed })
  await openPicker()
  fireEvent.click(within(screen.getByText(station.title).closest('li')!).getByRole('button', { name: /open/i }))
  fireEvent.click(await screen.findByRole('button', { name: /start station/i }))
  await screen.findByText(station.patient.opening)
  return ctx
}

test('asking reveals the scripted answer; nonsense gets the fallback', async () => {
  await startStation()
  say('Where is the pain?')
  expect(await screen.findByText(/middle of my chest/)).toBeTruthy()
  expect(within(screen.getByRole('list', { name: /revealed/i })).getByText(/asks about location/i)).toBeTruthy()
  say('What is your favourite movie?')
  expect(await screen.findByText(station.fallback)).toBeTruthy()
})

test('write-up, self-check and results record one OSCE event', async () => {
  const { store } = await startStation()
  say('When did it start?')
  fireEvent.click(screen.getByRole('button', { name: /finish encounter/i }))
  fireEvent.input(screen.getByLabelText(/assessment/i), { target: { value: 'ACS, likely STEMI' } })
  fireEvent.input(screen.getByLabelText(/plan/i), { target: { value: 'ECG, aspirin' } })
  fireEvent.click(screen.getByRole('button', { name: /show model answer/i }))
  fireEvent.click(screen.getByRole('checkbox', { name: /12-lead ECG within 10 minutes/i }))
  fireEvent.click(screen.getByRole('radio', { name: /^4$/ }))
  fireEvent.click(screen.getByRole('button', { name: /finish station/i }))
  expect(await screen.findByText(/critical items missed/i)).toBeTruthy()
  await waitFor(async () => {
    const evs: any[] = (await store.getEvents()).filter((e: any) => e.kind === 'osce')
    expect(evs).toHaveLength(1)
    expect(evs[0].items).toMatchObject({ onset: 'auto', ecg: 'self', aspirin: 'missed' })
  })
})

test('self-check only skips the encounter', async () => {
  await renderApp({ seed })
  await openPicker()
  fireEvent.click(within(screen.getByText(station.title).closest('li')!).getByRole('button', { name: /open/i }))
  fireEvent.click(await screen.findByRole('button', { name: /self-check only/i }))
  expect(screen.getByLabelText(/assessment/i)).toBeTruthy()
  expect(screen.queryByLabelText(/your question or action/i)).toBeNull()
})

test('Practice with Claude copies the station and a Claude score can be recorded', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const { store } = await renderApp({ seed })
  await openPicker()
  fireEvent.click(within(screen.getByText(station.title).closest('li')!).getByRole('button', { name: /open/i }))
  fireEvent.click(await screen.findByRole('button', { name: /practice with claude/i }))
  await waitFor(() => expect(writeText).toHaveBeenCalled())
  expect(writeText.mock.calls[0][0]).toContain('BEGIN STATION')
  fireEvent.input(screen.getByLabelText(/claude's score/i), { target: { value: '75' } })
  fireEvent.click(screen.getByRole('button', { name: /record claude score/i }))
  await waitFor(async () => expect((await store.getEvents()).find((e: any) => e.kind === 'osce')).toMatchObject({ mode: 'claude', score: 0.75 }))
})

test('a station in progress survives an app restart', async () => {
  const { store, unmount } = await startStation()
  say('When did it start?')
  await screen.findByText(/two hours ago/)
  await waitFor(async () => expect(await store.getActiveStation()).not.toBeNull())
  unmount()
  const App = (await import('../../src/app')).default
  render(<App deps={{ store, now: () => new Date(2026, 11, 12, 9), makeGitHub: () => null }} />)
  fireEvent.click(await screen.findByRole('button', { name: /resume station/i }))
  expect(await screen.findByText(/two hours ago/)).toBeTruthy()
})
