import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../helpers/ui'

const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const opt = (text: string) => screen.getByRole('button', { name: new RegExp(`^[A-E]\\. ${esc(text)}$`) })
const current = (bank: any[]) => bank.find((x) => x.stem === screen.getByTestId('stem').textContent)!

describe('changing answers and reporting from the summary', () => {
  it('lets me switch options before choosing how sure I was', async () => {
    const { bank } = await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByText(/question 1 of/i)
    const q = current(bank)
    const wrong = Object.entries(q.options).find(([l]) => l !== q.answer)![1] as string
    fireEvent.click(opt(wrong))
    expect(screen.getByText(/tap another option to change/i)).toBeTruthy()
    fireEvent.click(opt(q.options[q.answer]))
    expect(opt(q.options[q.answer]).getAttribute('aria-pressed')).toBe('true')
    expect(opt(wrong).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: /^sure$/i }))
    expect(screen.getByText('Correct.')).toBeTruthy()
    expect((opt(wrong) as HTMLButtonElement).disabled).toBe(true)
  })

  it('reports a missed question from the end-of-session list', async () => {
    const { bank, store } = await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByText(/question 1 of 3/i)
    let missed = ''
    for (let i = 0; i < 3; i++) {
      const q = current(bank)
      const pick = i === 0 ? (Object.entries(q.options).find(([l]) => l !== q.answer)![1] as string) : q.options[q.answer]
      if (i === 0) missed = q.id
      fireEvent.click(opt(pick))
      fireEvent.click(screen.getByRole('button', { name: /^sure$/i }))
      fireEvent.click(screen.getByRole('button', { name: i < 2 ? /next/i : /finish/i }))
    }
    const list = await screen.findByRole('list', { name: 'Missed questions' })
    fireEvent.click(list.querySelector('button.report-toggle')!)
    fireEvent.input(screen.getByLabelText(/what's wrong with this question/i), { target: { value: 'Solution is wrong' } })
    fireEvent.click(screen.getByRole('button', { name: /send report/i }))
    await waitFor(async () => {
      const flags = (await store.getEvents()).filter((e: any) => e.kind === 'flag')
      expect(flags).toHaveLength(1)
      expect((flags[0] as any).qid).toBe(missed)
      expect((flags[0] as any).note).toBe('Solution is wrong')
    })
    expect(await screen.findByText(/report sent/i)).toBeTruthy()
    fireEvent.click(within(list).getByRole('button', { name: /mark as checked/i }))
    await waitFor(async () => {
      const v = (await store.getEvents()).filter((e: any) => e.kind === 'verify')
      expect(v.map((e: any) => [e.qid, e.verified])).toEqual([[missed, true]])
    })
  })
})
