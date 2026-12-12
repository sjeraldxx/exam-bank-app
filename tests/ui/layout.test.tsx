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

import { fireEvent } from '@testing-library/preact'
import { installMedia as install2, setWide as rotate } from '../helpers/media'
describe('rotation', () => {
  it('keeps the current question and chosen answer when the screen changes shape', async () => {
    install2(false)
    const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any
    await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    const stem = (await screen.findByTestId('stem')).textContent
    const opt = screen.getAllByRole('button', { name: /^[A-E]\. / })[1]
    fireEvent.click(opt)
    act(() => rotate(true))
    expect(screen.getByTestId('stem').textContent).toBe(stem)
    expect(screen.getAllByRole('button', { name: /^[A-E]\. / }).some((b) => b.getAttribute('aria-pressed') === 'true')).toBe(true)
    expect(screen.getByText(/how sure were you/i)).toBeTruthy()
  })
})
