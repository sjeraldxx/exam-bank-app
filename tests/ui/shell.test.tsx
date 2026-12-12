import { fireEvent, screen, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../helpers/ui'

describe('app shell', () => {
  it('has four icon tabs', async () => {
    await renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Sections' })
    for (const n of ['Study', 'Progress', 'Bank', 'Settings']) {
      const b = within(nav).getByRole('button', { name: n })
      expect(b.querySelector('svg')).toBeTruthy()
    }
    expect(within(nav).queryByRole('button', { name: 'Add' })).toBeNull()
  })
  it('Bank holds Add questions', async () => {
    await renderApp()
    fireEvent.click(within(await screen.findByRole('navigation', { name: 'Sections' })).getByRole('button', { name: 'Bank' }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Add questions' }))
    expect(await screen.findByRole('heading', { name: 'Add questions' })).toBeTruthy()
  })
  it('the old Add route lands on Bank', async () => {
    await renderApp({ initialRoute: 'import' })
    expect(await screen.findByRole('heading', { name: 'Add questions' })).toBeTruthy()
    expect(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('button', { name: 'Bank' }).getAttribute('aria-current')).toBe('page')
  })
})
