import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { beforeEach, expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'

beforeEach(() => localStorage.clear())
const plan = (coverage?: any) => ({ kind: 'plan', id: 'p1', at: '2026-12-01T00:00:00.000Z', device: 'phone', exams: [{ label: 'Comprehensive exam', date: '2027-02-20', ...(coverage ? { coverage } : {}) }] } as any)

test('an exam can be given subjects and topics, and saving keeps them', async () => {
  const { store } = await renderApp({ initialRoute: 'plan', events: [plan()] })
  fireEvent.click(await screen.findByRole('button', { name: /what comprehensive exam covers/i }))
  const ed = await screen.findByRole('group', { name: /coverage for comprehensive exam/i })
  fireEvent.click(within(ed).getByRole('checkbox', { name: 'Anatomy & Histology' }))
  fireEvent.click(within(ed).getByRole('checkbox', { name: 'Thoracic landmarks' }))
  fireEvent.click(screen.getByRole('button', { name: /save dates/i }))
  await waitFor(async () => {
    const last = (await store.getEvents()).filter((e: any) => e.kind === 'plan').at(-1) as any
    expect(last.exams[0].coverage).toEqual({ subjects: ['ANAT'], topics: ['Thoracic landmarks'] })
  })
})

test('a pasted syllabus is matched to bank topics for you to confirm', async () => {
  const { store } = await renderApp({ initialRoute: 'plan', events: [plan()] })
  fireEvent.click(await screen.findByRole('button', { name: /what comprehensive exam covers/i }))
  const ed = await screen.findByRole('group', { name: /coverage for comprehensive exam/i })
  fireEvent.input(within(ed).getByLabelText(/paste your syllabus/i), { target: { value: '1. Nerves of the upper limb\n2. Thoracic landmarks and levels\n3. Embryology' } })
  fireEvent.click(within(ed).getByRole('button', { name: /match to topics/i }))
  const found = await within(ed).findByRole('list', { name: /matches/i })
  expect(within(found).getAllByRole('checkbox')).toHaveLength(2)
  fireEvent.click(within(found).getByRole('checkbox', { name: /thoracic landmarks/i }))
  expect(within(ed).getByText(/no match: embryology/i)).toBeTruthy()
  fireEvent.click(within(ed).getByRole('button', { name: /add ticked topics/i }))
  fireEvent.click(screen.getByRole('button', { name: /save dates/i }))
  await waitFor(async () => {
    const last = (await store.getEvents()).filter((e: any) => e.kind === 'plan').at(-1) as any
    expect(last.exams[0].coverage).toEqual({ subjects: [], topics: ['Upper limb nerves'] })
  })
})

test("a session can be built from the next exam's coverage", async () => {
  await renderApp({ initialRoute: 'setup', events: [plan({ subjects: [], topics: ['Thoracic landmarks'] })] })
  fireEvent.click(await screen.findByRole('radio', { name: /this exam's coverage/i }))
  expect(await screen.findByText(/1 question/i)).toBeTruthy()
})

test("Progress shows how far you are into the next exam's coverage", async () => {
  await renderApp({ initialRoute: 'progress', events: [plan({ subjects: [], topics: ['Upper limb nerves'] })] })
  const c = await screen.findByRole('region', { name: /comprehensive exam coverage/i })
  expect(within(c).getByText(/0 of 2 questions seen/i)).toBeTruthy()
})
