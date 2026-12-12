import { fireEvent, screen } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { CHEER_VARIANTS } from '../../src/personal/cheers'
import { renderApp } from '../helpers/ui'

const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function answer(bank: any[], correct: boolean) {
  const q = bank.find((x) => x.stem === screen.getByTestId('stem').textContent)!
  const wanted = correct ? q.options[q.answer] : Object.entries(q.options).find(([l]) => l !== q.answer)![1]
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^[A-E]\\. ${esc(String(wanted))}$`) }))
  fireEvent.click(screen.getByRole('button', { name: /^sure$/i }))
  return q
}

describe('quiz and summary', () => {
  it('marks the wrong pick and the right answer', async () => {
    const { bank } = await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByText(/question 1 of/i)
    answer(bank, false)
    expect(screen.getByRole('img', { name: 'Wrong' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Correct' })).toBeTruthy()
  })
  it('ends with a score and a cheer', async () => {
    const { bank } = await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByText(/question 1 of 3/i)
    for (let i = 0; i < 3; i++) {
      answer(bank, true)
      fireEvent.click(screen.getByRole('button', { name: i < 2 ? /next/i : /finish/i }))
    }
    expect(await screen.findByText('3/3')).toBeTruthy()
    const titles = CHEER_VARIANTS.celebrate.map((v) => v.title.replace('{name}', ''))
    const shown = screen.getByRole('heading', { level: 2 }).textContent!
    expect(titles).toContain(shown)
    expect(screen.getByRole('button', { name: /back to study/i })).toBeTruthy()
  })
})
