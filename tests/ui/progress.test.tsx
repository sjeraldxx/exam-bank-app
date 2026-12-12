import { fireEvent, screen, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { att } from '../helpers/make'
import { renderApp } from '../helpers/ui'

const tab = (n: RegExp) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('button', { name: n }))
const misses = (bank: any[]) => Array.from({ length: 5 }, (_, i) => att(bank[0].id, new Date(2026, 11, 11, 9, i).toISOString(), false))

describe('Progress', () => {
  it('collapses coverage by subject', async () => {
    const { bank } = await renderApp()
    tab(/^progress$/i)
    const row = await screen.findByRole('button', { name: /Anatomy & Histology/ })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    const cov = screen.getByRole('region', { name: 'Coverage' })
    expect(within(cov).queryByText(bank[0].topic)).toBeNull()
    fireEvent.click(row)
    expect(row.getAttribute('aria-expanded')).toBe('true')
    expect(within(cov).getByText(bank[0].topic)).toBeTruthy()
  })
  it('shows a streak tile', async () => {
    await renderApp({ eventsFor: (bank) => [att(bank[0].id, new Date(2026, 11, 12, 7).toISOString(), true)] })
    tab(/^progress$/i)
    expect(await screen.findByText(/day streak/i)).toBeTruthy()
  })
  it('practice on a weak spot opens a session for that topic', async () => {
    const { bank } = await renderApp({ eventsFor: misses })
    tab(/^progress$/i)
    const weak = await screen.findByRole('region', { name: 'Weak spots' })
    fireEvent.click(within(weak).getByRole('button', { name: `Practice ${bank[0].topic}` }))
    expect(await screen.findByRole('heading', { name: 'New session' })).toBeTruthy()
    expect((screen.getByRole('radio', { name: /choose topics/i }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: bank[0].topic }) as HTMLInputElement).checked).toBe(true)
  })
})
