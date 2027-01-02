import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '../helpers/ui'

const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const opt = (text: string) => screen.getByRole('button', { name: new RegExp(`^[A-E]\\. ${esc(text)}$`) })
const current = (bank: any[]) => bank.find((x) => x.stem === screen.getByTestId('stem').textContent)!
const events = async (store: any, kind: string) => (await store.getEvents()).filter((e: any) => e.kind === kind)

describe('restore history from a backup', () => {
  it('adds only the records this device does not have', async () => {
    const { store } = await renderApp({ initialRoute: 'settings', events: [light] })
    const backup = [light, { kind: 'checkin', id: 'old-1', at: '2026-11-01T00:00:00Z', device: 'ipad', date: '2026-11-01', dayType: 'lockin' }].map((e) => JSON.stringify(e)).join('\n')
    const file = new File([backup], 'exam-bank-history.jsonl', { type: 'application/json' })
    fireEvent.change(await screen.findByLabelText(/restore history from a backup/i), { target: { files: [file] } })
    expect(await screen.findByText(/added 1 study record/i)).toBeTruthy()
    expect((await events(store, 'checkin')).map((e: any) => e.id).sort()).toEqual(['c1', 'old-1'])
  })
})

describe('pasting questions from Claude', () => {
  it('reads pasted CSV like a file', async () => {
    await renderApp({ initialRoute: 'import', withBank: false })
    const { fx } = await import('../helpers/fx')
    const text = fx('valid.csv')
    fireEvent.input(await screen.findByLabelText(/paste csv/i), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: /check pasted questions/i }))
    expect(await screen.findByText('Exam Bank CSV.')).toBeTruthy()
  })
})

describe('teach it back', () => {
  it('saves my own explanation after the answer is shown', async () => {
    const { bank, store } = await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByText(/question 1 of/i)
    const q = current(bank)
    fireEvent.click(opt(q.options[q.answer]))
    fireEvent.click(screen.getByRole('button', { name: /^sure$/i }))
    fireEvent.click(screen.getByRole('button', { name: /teach it back/i }))
    fireEvent.input(screen.getByLabelText(/explain it in your own words/i), { target: { value: 'Because the nerve runs there.' } })
    fireEvent.click(screen.getByRole('button', { name: /save explanation/i }))
    await waitFor(async () => expect((await events(store, 'teachback'))[0]).toMatchObject({ qid: q.id, text: 'Because the nerve runs there.' }))
    await waitFor(() => expect(within(document.querySelector('.teachback') as HTMLElement).getByRole('button', { name: /check with claude/i })).toBeTruthy())
  })
})

describe('weekly goals and report', () => {
  it('shows this week against goals I set', async () => {
    const { store } = await renderApp({ initialRoute: 'progress', events: [light] })
    expect(await screen.findByRole('heading', { name: /this week/i })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /set weekly goals/i }))
    fireEvent.input(screen.getByLabelText(/questions per week/i), { target: { value: '150' } })
    fireEvent.input(screen.getByLabelText(/study hours per week/i), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: /save goals/i }))
    await waitFor(async () => expect((await events(store, 'goals'))[0]).toMatchObject({ questionsPerWeek: 150, studyHoursPerWeek: 12 }))
    expect(await screen.findByText(/of 150 questions/i)).toBeTruthy()
  })
})

describe('calendar export', () => {
  it('downloads the next four weeks as a calendar file', async () => {
    const created: Blob[] = []
    const orig = URL.createObjectURL
    URL.createObjectURL = vi.fn((b: Blob) => { created.push(b); return 'blob:x' }) as any
    URL.revokeObjectURL = URL.revokeObjectURL ?? (() => {})
    try {
      await renderApp({ initialRoute: 'calendar', events: [light] })
      fireEvent.click(await screen.findByRole('button', { name: /add to phone calendar/i }))
      expect(created).toHaveLength(1)
      expect(await created[0].text()).toContain('BEGIN:VCALENDAR')
    } finally { URL.createObjectURL = orig }
  })
})

describe('road to the PLE', () => {
  it('suggests milestones and saves them', async () => {
    const { store } = await renderApp({ initialRoute: 'plan', events: [light] })
    expect(await screen.findByRole('heading', { name: /road to the ple/i })).toBeTruthy()
    expect(screen.getByDisplayValue(/clerkship/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /save roadmap/i }))
    await waitFor(async () => expect((await events(store, 'roadmap'))[0].milestones.length).toBeGreaterThanOrEqual(3))
    expect((await screen.findAllByText(/days? left/i)).length).toBeGreaterThan(0)
  })
})

describe('teach-backs in the Bank', () => {
  it('lists what I wrote for a question', async () => {
    const { bank } = await renderApp({ initialRoute: 'bank', eventsFor: (b) => [light, { kind: 'teachback', id: 't1', at: new Date(2026, 11, 11, 9).toISOString(), device: 'phone', qid: b[0].id, text: 'My own words here.' } as any] })
    fireEvent.click(await screen.findByText(bank[0].stem))
    expect(await screen.findByText('My own words here.')).toBeTruthy()
  })
})

describe('saved roadmap', () => {
  it('shows a compact timeline with an edit button', async () => {
    const rm = { kind: 'roadmap', id: 'r1', at: new Date(2026, 11, 11).toISOString(), device: 'phone', milestones: [{ id: 'ple', title: 'PLE', date: '2030-03-01', focus: 'Mock boards' }] } as any
    await renderApp({ initialRoute: 'plan', events: [light, rm] })
    expect(await screen.findByText('PLE')).toBeTruthy()
    expect(screen.queryByDisplayValue('PLE')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /edit milestones/i }))
    expect(screen.getByDisplayValue('PLE')).toBeTruthy()
  })
})

describe('review fixes', () => {
  it('syncs before restoring, and only queues records the repo lacks', async () => {
    const { store } = await renderApp({ initialRoute: 'settings', events: [light] })
    const bad = { kind: 'recall', id: 'bad', at: '2026-11-01T00:00:00Z', device: 'ipad' }
    const good = { kind: 'checkin', id: 'old-2', at: '2026-11-01T00:00:00Z', device: 'ipad', date: '2026-11-01', dayType: 'lockin' }
    const file = new File([[bad, good].map((e) => JSON.stringify(e)).join('\n')], 'h.jsonl')
    fireEvent.change(await screen.findByLabelText(/restore history from a backup/i), { target: { files: [file] } })
    expect(await screen.findByText(/added 1 study record/i)).toBeTruthy()
    expect((await store.getEvents()).some((e: any) => e.id === 'bad')).toBe(false)
  })
  it('offers teach it back in the session summary', async () => {
    const { bank } = await renderApp({ events: [light] })
    fireEvent.click(await screen.findByRole('button', { name: /continue studying/i }))
    await screen.findByText(/question 1 of 3/i)
    for (let i = 0; i < 3; i++) {
      const q = current(bank)
      const pick = i === 0 ? (Object.entries(q.options).find(([l]) => l !== q.answer)![1] as string) : q.options[q.answer]
      fireEvent.click(opt(pick))
      fireEvent.click(screen.getByRole('button', { name: /^sure$/i }))
      fireEvent.click(screen.getByRole('button', { name: i < 2 ? /next/i : /finish/i }))
    }
    const list = await screen.findByRole('list', { name: 'Missed questions' })
    expect(within(list).getByRole('button', { name: /teach it back/i })).toBeTruthy()
  })
  it('always labels estimated roadmap dates', async () => {
    const rm = { kind: 'roadmap', id: 'r1', at: new Date(2026, 11, 11).toISOString(), device: 'phone', milestones: [{ id: 'ple', title: 'PLE', date: '2030-03-01', focus: '', estimate: true }] } as any
    await renderApp({ initialRoute: 'plan', events: [light, rm] })
    expect(await screen.findByText(/estimated date/i)).toBeTruthy()
  })
})
