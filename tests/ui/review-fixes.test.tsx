import { fireEvent, screen, waitFor } from '@testing-library/preact'
import { beforeEach, describe, expect, it } from 'vitest'
import { att, q } from '../helpers/make'
import { renderApp } from '../helpers/ui'

const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any
const prof = (name: string, at: string, id: string) => ({ kind: 'profile', id, at, device: 'ipad', name }) as any

beforeEach(() => localStorage.clear())

describe('review fixes', () => {
  it('personal best cheers once per day, not on every new count', async () => {
    const earlier = (bank: any[]) => Array.from({ length: 2 }, (_, i) => att(bank[0].id, new Date(2026, 11, 10, 9, i).toISOString(), true))
    const today = (bank: any[], n: number) => Array.from({ length: n }, (_, i) => att(bank[1].id, new Date(2026, 11, 12, 7, i).toISOString(), true))
    const first = await renderApp({ events: [light], eventsFor: (b) => [...earlier(b), ...today(b, 3)] })
    expect(await screen.findByText(/new personal best/i)).toBeTruthy()
    const store = first.store
    first.unmount()
    await store.addEvents([att(first.bank[1].id, new Date(2026, 11, 12, 8, 30).toISOString(), true)], false)
    const { render } = await import('@testing-library/preact')
    const App = (await import('../../src/app')).default
    render(<App deps={{ store, now: () => new Date(2026, 11, 12, 9), makeGitHub: () => null }} />)
    await screen.findByRole('button', { name: /continue studying/i })
    await new Promise((r) => setTimeout(r, 150))
    expect(screen.queryByText(/new personal best/i)).toBeNull()
  })

  it('saving study settings does not overwrite a newer name from another device', async () => {
    const { store } = await renderApp({ initialRoute: 'settings', events: [prof('Rey', '2026-12-11T10:00:00Z', 'p1')] })
    await screen.findByLabelText('Your name')
    await store.addEvents([prof('Reynaldo', '2026-12-12T00:30:00Z', 'p2')], false)
    fireEvent.input(screen.getByLabelText('Questions per session'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save study settings' }))
    await waitFor(async () => expect((await store.getSettings()).defaultSessionSize).toBe(25))
    fireEvent.click(screen.getByRole('button', { name: 'Save study settings' }))
    await new Promise((r) => setTimeout(r, 50))
    expect((await store.getEvents()).filter((e: any) => e.kind === 'profile')).toHaveLength(2)
  })

  it('Continue explains when nothing can be studied on this device', async () => {
    await renderApp({ withBank: false, events: [light], seed: (s) => s.putQuestions([q({ media: ['media/missing.jpg'] }), q({ media: ['media/missing2.jpg'] })]) })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    expect(await screen.findByText(/images haven't downloaded|nothing ready/i)).toBeTruthy()
  })
})
