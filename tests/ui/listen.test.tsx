import { act, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { renderApp } from '../helpers/ui'

const spoken: string[] = []
let pending: any[] = []
beforeEach(() => {
  spoken.length = 0; pending = []
  ;(globalThis as any).SpeechSynthesisUtterance = class { text: string; rate = 1; lang = ''; voice: any; onend: any; constructor(t: string) { this.text = t } }
  ;(window as any).speechSynthesis = {
    getVoices: () => [{ lang: 'en-PH', name: 'PH' }],
    speak: (u: any) => { spoken.push(u.text); pending.push(u) },
    cancel: () => { pending = [] },
  }
})
afterEach(() => { delete (window as any).speechSynthesis; delete (globalThis as any).SpeechSynthesisUtterance; vi.useRealTimers() })

const endCurrent = async () => { const u = pending.shift(); await act(async () => { u?.onend?.(); await vi.advanceTimersByTimeAsync(6000) }) }

test('Listen reads recent misses: question, options, a pause, then the answer', async () => {
  const { bank } = await renderApp({ initialRoute: 'listen', eventsFor: (b) => [{ kind: 'attempt', id: 'm1', at: new Date(2026, 11, 11).toISOString(), device: 'p', sessionId: 's', qid: b[0].id, chosen: 'A', correct: false, confidence: 'sure', ms: 1, mode: 'tutor', wasDue: false }] })
  await screen.findByText(/1 of 1/)
  fireEvent.click(screen.getByRole('radio', { name: /questions, then answers/i }))
  vi.useFakeTimers()
  fireEvent.click(screen.getByRole('button', { name: /^play$/i }))
  expect(spoken[0]).toBe(bank[0].topic)
  for (let i = 0; i < 6; i++) await endCurrent()
  expect(spoken[1]).toBe(bank[0].stem)
  expect(spoken.some((t) => t.startsWith(`The answer is ${bank[0].answer}.`))).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /pause/i }))
  expect(screen.getByRole('button', { name: /^play$/i })).toBeTruthy()
})

test('Listen explains when speech is not available', async () => {
  delete (window as any).speechSynthesis
  await renderApp({ initialRoute: 'listen' })
  await screen.findByText(/can't read text aloud/i)
})
