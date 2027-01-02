import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { beforeEach, describe, expect, it } from 'vitest'
import { caseJson, drugJson } from '../helpers/rx'
import { parseDrug, parseRxCase } from '../../src/rx/parse'
import { renderApp } from '../helpers/ui'

const light = { kind: 'checkin', id: 'c1', at: new Date(2026, 11, 12, 8).toISOString(), device: 'phone', date: '2026-12-12', dayType: 'light' } as any
const seed = async (s: any) => {
  await s.putCourseFile('rx/drugs/amoxicillin.json', { drug: parseDrug(drugJson({ boxedWarning: 'Test boxed warning text' }), 'rx/drugs/amoxicillin.json').drug })
  await s.putCourseFile('rx/drugs/cotrimoxazole.json', { drug: parseDrug(drugJson({ id: 'cotrimoxazole', name: 'Co-trimoxazole' }), 'rx/drugs/cotrimoxazole.json').drug })
  await s.putCourseFile('rx/cases/p1.json', { rxCase: parseRxCase(caseJson(), 'rx/cases/p1.json').rxCase })
}
const open = async () => {
  const r = await renderApp({ events: [light], seed })
  fireEvent.click(await screen.findByRole('button', { name: /prescribe/i }))
  await screen.findByRole('heading', { name: 'Prescribe' })
  return r
}
const opt = (name: string) => screen.getByRole('button', { name })

beforeEach(() => localStorage.clear())

describe('Prescribe', () => {
  it('shows on Study and lists conditions', async () => {
    await open()
    expect(screen.getByText('Pneumonia in children')).toBeTruthy()
  })

  it('runs a case: change a pick, check, dose, twist, finish and record', async () => {
    const { store } = await open()
    fireEvent.click(screen.getByRole('button', { name: /start a case/i }))
    await screen.findByText('Cough for 3 days, RR 48.')
    fireEvent.click(opt('Cough or cold'))
    fireEvent.click(opt('Pneumonia'))
    expect(opt('Pneumonia').getAttribute('aria-pressed')).toBe('true')
    expect(opt('Cough or cold').getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByText(/chest indrawing/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText('Fast breathing.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect((screen.getByLabelText('Unit') as HTMLSelectElement).value).toBe('')
    fireEvent.input(screen.getByLabelText('Dose'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'mg' } })
    fireEvent.change(screen.getByLabelText('How often'), { target: { value: 'BID' } })
    fireEvent.input(screen.getByLabelText(/how many days/i), { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText(/duration: not quite/i)).toBeTruthy()
    expect(screen.getByText(/450–500 mg, BID, for 5 days/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText(/chest indrawing/)).toBeTruthy()
    fireEvent.click(opt('Refer'))
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(screen.getByRole('button', { name: 'Finish case' }))
    expect(await screen.findByText(/2 of 3 steps right/i)).toBeTruthy()
    expect(screen.getByText('Oral amoxicillin')).toBeTruthy()
    await waitFor(async () => {
      const r = (await store.getEvents()).filter((e: any) => e.kind === 'recall')
      expect(r.map((e: any) => [e.itemId, e.rating])).toEqual([['rx/rx-pneumonia-child-1', 'hard']])
    })
  })

  it('opens drug cards from a case and from the drug list', async () => {
    await open()
    fireEvent.input(screen.getByLabelText('Find a drug'), { target: { value: 'trimox' } })
    const list = screen.getByRole('list', { name: 'Drugs' })
    expect(within(list).queryByText('Amoxicillin')).toBeNull()
    fireEvent.click(within(list).getByRole('button', { name: 'Co-trimoxazole' }))
    const dlg = screen.getByRole('dialog', { name: 'Co-trimoxazole' })
    await waitFor(() => expect(dlg.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /start a case/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Pneumonia' }))
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.input(screen.getByLabelText('Dose'), { target: { value: '450' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'mg' } })
    fireEvent.change(screen.getByLabelText('How often'), { target: { value: 'BID' } })
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    fireEvent.click(screen.getByRole('button', { name: 'Amoxicillin' }))
    const card = screen.getByRole('dialog', { name: 'Amoxicillin' })
    expect(within(card).getByText('Test boxed warning text')).toBeTruthy()
  })

  it('reports a problem with a case', async () => {
    const { store } = await open()
    fireEvent.click(screen.getByRole('button', { name: /start a case/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Report a problem' }))
    fireEvent.input(screen.getByLabelText(/what's wrong/i), { target: { value: 'Dose outdated' } })
    fireEvent.click(screen.getByRole('button', { name: /send report/i }))
    await waitFor(async () => expect((await store.getEvents()).filter((e: any) => e.kind === 'flag').map((e: any) => e.qid)).toEqual(['rx/rx-pneumonia-child-1']))
  })
})
