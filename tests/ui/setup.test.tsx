import { fireEvent, screen } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../helpers/ui'

describe('New session', () => {
  it('has a sticky start button that names the count', async () => {
    await renderApp({ initialRoute: 'setup', settings: { defaultSessionSize: 2 } })
    const b = await screen.findByRole('button', { name: 'Start 2 questions' })
    expect(b.closest('.sticky-cta')).toBeTruthy()
  })
  it('caps the count to what matches', async () => {
    await renderApp({ initialRoute: 'setup' })
    expect(await screen.findByRole('button', { name: 'Start 3 questions' })).toBeTruthy()
  })
  it('explains when nothing is due', async () => {
    await renderApp({ initialRoute: 'setup' })
    fireEvent.click(await screen.findByRole('radio', { name: /due reviews/i }))
    expect(screen.getByText(/nothing due right now/i)).toBeTruthy()
    expect((screen.getByRole('button', { name: /^start/i }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('steps the count with plus and minus', async () => {
    await renderApp({ initialRoute: 'setup', settings: { defaultSessionSize: 20 } })
    const field = await screen.findByLabelText(/number of questions/i) as HTMLInputElement
    fireEvent.click(screen.getByRole('button', { name: 'Fewer questions' }))
    expect(field.value).toBe('15')
    fireEvent.click(screen.getByRole('button', { name: 'More questions' }))
    expect(field.value).toBe('20')
  })
})
