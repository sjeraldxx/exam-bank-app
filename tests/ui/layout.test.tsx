import { act, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { useWide } from '../../src/ui/useMedia'
import { installMedia, removeMedia, setWide } from '../helpers/media'

function Probe() { return <p>{useWide() ? 'wide' : 'narrow'}</p> }

afterEach(() => removeMedia())

describe('useWide', () => {
  it('follows the media query and its changes', () => {
    installMedia(true)
    render(<Probe />)
    expect(screen.getByText('wide')).toBeTruthy()
    act(() => setWide(false))
    expect(screen.getByText('narrow')).toBeTruthy()
  })
  it('is narrow when matchMedia is missing', () => {
    removeMedia()
    render(<Probe />)
    expect(screen.getByText('narrow')).toBeTruthy()
  })
})

import { renderApp } from '../helpers/ui'
import { within } from '@testing-library/preact'
describe('navigation names', () => {
  it('tabs keep their names even when labels are hidden', async () => {
    await renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Sections' })
    for (const n of ['Study', 'Progress', 'Bank', 'Settings']) expect(within(nav).getByRole('button', { name: n }).getAttribute('aria-label')).toBe(n)
  })
})
