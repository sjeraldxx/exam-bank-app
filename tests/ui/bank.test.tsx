import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../helpers/ui'

const openBank = async () => fireEvent.click(within(await screen.findByRole('navigation', { name: 'Sections' })).getByRole('button', { name: 'Bank' }))

describe('Bank', () => {
  it('shows the bank size and a browsable list', async () => {
    const { bank } = await renderApp()
    await openBank()
    expect(await screen.findByText(`${bank.length} questions`)).toBeTruthy()
    expect(screen.getAllByRole('listitem', { name: /question/i })).toHaveLength(bank.length)
  })
  it('searches stems and topics', async () => {
    const { bank } = await renderApp()
    await openBank()
    fireEvent.input(await screen.findByRole('searchbox', { name: /search questions/i }), { target: { value: 'THORACIC' } })
    const items = screen.getAllByRole('listitem', { name: /question/i })
    expect(items.length).toBe(bank.filter((q) => /thoracic/i.test(q.stem + q.topic)).length)
  })
  it('opens a question with its answer and lets you mark it checked', async () => {
    const { bank, store } = await renderApp()
    await openBank()
    fireEvent.click((await screen.findAllByRole('button', { name: /open question/i }))[0])
    expect(await screen.findByText(bank[0].explanation)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as checked' }))
    await waitFor(async () => expect((await store.getEvents()).some((e: any) => e.kind === 'verify' && e.qid === bank[0].id && e.verified)).toBe(true))
  })
  it('flags a problem with a note', async () => {
    const { bank, store } = await renderApp()
    await openBank()
    fireEvent.click((await screen.findAllByRole('button', { name: /open question/i }))[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Flag a problem' }))
    fireEvent.input(screen.getByLabelText(/what's wrong/i), { target: { value: 'typo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(async () => expect((await store.getEvents()).some((e: any) => e.kind === 'flag' && e.qid === bank[0].id && e.note === 'typo')).toBe(true))
  })
})
