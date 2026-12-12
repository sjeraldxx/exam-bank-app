import { fireEvent, screen, waitFor } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { att } from '../helpers/make'
import { renderApp } from '../helpers/ui'

const profile = { kind: 'profile', id: 'p1', at: '2026-12-11T10:00:00Z', device: 'phone', name: 'Ana' } as any
const lightDay = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any

describe('Study screen', () => {
  it('greets by name and time of day', async () => {
    await renderApp({ events: [profile] })
    expect(await screen.findByRole('heading', { name: /(Good morning|Maayong buntag|Rise and review), Ana/ })).toBeTruthy()
  })
  it('shows a quote that changes on tap', async () => {
    await renderApp({ events: [profile] })
    const q = await screen.findByRole('button', { name: /another quote/i })
    const before = q.textContent
    fireEvent.click(q)
    await waitFor(() => expect(screen.getByRole('button', { name: /another quote/i }).textContent).not.toBe(before))
  })
  it('Continue studying starts a session right away', async () => {
    await renderApp({ events: [profile, lightDay] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    expect(await screen.findByText(/question 1 of 3/i)).toBeTruthy()
  })
  it('weak spots shortcut explains when there is nothing to fix', async () => {
    await renderApp({ events: [lightDay] })
    const b = await screen.findByRole('button', { name: /weak spots/i })
    expect((b as HTMLButtonElement).disabled).toBe(false)
    expect(b.textContent).toMatch(/no weak topics yet/i)
    fireEvent.click(b)
    expect(await screen.findByText(/keep answering/i)).toBeTruthy()
  })
  it('shows the streak', async () => {
    const days = [10, 11, 12].map((d) => att('Q1', new Date(2026, 11, d, 7).toISOString(), true))
    await renderApp({ events: [lightDay], eventsFor: (bank) => days.map((e) => ({ ...e, qid: bank[0].id })) })
    expect(await screen.findByText(/3-day streak/i)).toBeTruthy()
  })
})
