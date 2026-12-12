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

describe('Bank master–detail', () => {
  const openBank = async () => fireEvent.click(within(await screen.findByRole('navigation', { name: 'Sections' })).getByRole('button', { name: 'Bank' }))
  it('shows the list and the question together on wide screens', async () => {
    install2(true)
    const { bank } = await renderApp()
    await openBank()
    expect(await screen.findByText(/pick a question/i)).toBeTruthy()
    fireEvent.click((await screen.findAllByRole('button', { name: /open question/i }))[0])
    expect(await screen.findByText(bank[0].explanation)).toBeTruthy()
    expect(screen.getByRole('searchbox', { name: /search questions/i })).toBeTruthy()
  })
  it('falls back to one pane when the screen narrows, keeping the open question', async () => {
    install2(true)
    const { bank } = await renderApp()
    await openBank()
    fireEvent.click((await screen.findAllByRole('button', { name: /open question/i }))[0])
    await screen.findByText(bank[0].explanation)
    act(() => rotate(false))
    expect(screen.getByText(bank[0].explanation)).toBeTruthy()
    expect(screen.queryByRole('searchbox', { name: /search questions/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /back to the list/i }))
    expect(await screen.findByRole('searchbox', { name: /search questions/i })).toBeTruthy()
  })
})
