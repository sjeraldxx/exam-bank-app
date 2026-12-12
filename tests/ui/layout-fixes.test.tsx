import { act, fireEvent, screen, within } from '@testing-library/preact'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { RAIL_QUERY } from '../../src/ui/useMedia'
import { installMedia, removeMedia } from '../helpers/media'
import { renderApp } from '../helpers/ui'

afterEach(() => removeMedia())
const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any

describe('layout fixes', () => {
  it('short-landscape rail only applies from 560px wide (keyboard on a small phone)', () => {
    expect(RAIL_QUERY).toContain('(min-width: 560px)')
    const css = readFileSync('src/styles.css', 'utf8')
    const shortClauses = css.match(/@media[^{]*max-height: (520|420)px[^{]*\{/g) ?? []
    expect(shortClauses.length).toBeGreaterThan(0)
    for (const c of shortClauses) expect(c, c).toContain('min-width: 560px')
    expect(css).toContain(`@media ${RAIL_QUERY} {`)
  })
  it('only reserves room for the rail when the rail is shown', async () => {
    installMedia(true)
    const { container } = await renderApp({ events: [light] })
    await screen.findByRole('navigation', { name: 'Sections' })
    expect(container.querySelector('.app')!.classList.contains('has-rail')).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByTestId('stem')
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull()
    expect(container.querySelector('.app')!.classList.contains('has-rail')).toBe(false)
  })
})
