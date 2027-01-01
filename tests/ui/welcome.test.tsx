import { fireEvent, screen, waitFor } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../helpers/ui'

describe('Welcome', () => {
  it('asks for a name and greets with it', async () => {
    const { store } = await renderApp({ settings: { welcomed: false } })
    const field = await screen.findByLabelText(/what should i call you/i)
    fireEvent.input(field, { target: { value: 'Ana' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByText(/\bAna\b/)
    const evs = await store.getEvents()
    expect(evs.some((e: any) => e.kind === 'profile' && e.name === 'Ana')).toBe(true)
  })
  it('can be skipped and does not come back', async () => {
    const { store, unmount } = await renderApp({ settings: { welcomed: false } })
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(screen.queryByLabelText(/what should i call you/i)).toBeNull())
    expect((await store.getEvents()).some((e: any) => e.kind === 'profile')).toBe(false)
    expect((await store.getSettings()).welcomed).toBe(true)
    unmount()
  })
  it('is skipped when a name already synced from another device', async () => {
    await renderApp({ settings: { welcomed: false }, events: [{ kind: 'profile', id: 'p1', at: '2026-12-11T10:00:00Z', device: 'ipad', name: 'Ana' } as any] })
    await screen.findByText(/\bAna\b/)
    expect(screen.queryByLabelText(/what should i call you/i)).toBeNull()
  })
})

describe('Settings → You', () => {
  it('renames and saves the default session size', async () => {
    const { store } = await renderApp({ initialRoute: 'settings' })
    fireEvent.input(await screen.findByLabelText('Your name'), { target: { value: 'Rey' } })
    fireEvent.input(screen.getByLabelText('Questions per session'), { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save study settings' }))
    await waitFor(async () => expect((await store.getEvents()).some((e: any) => e.kind === 'profile' && e.name === 'Rey')).toBe(true))
    await waitFor(async () => expect((await store.getSettings()).defaultSessionSize).toBe(30))
  })
})
