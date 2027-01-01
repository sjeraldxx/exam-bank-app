import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { expect, test } from 'vitest'
import { renderApp } from '../helpers/ui'
;(globalThis as any).ResizeObserver = class { observe() {} disconnect() {} }
;(globalThis as any).IntersectionObserver ??= class { observe() {} disconnect() {} unobserve() {} }

const note = { path: 'notes/Anatomy/Upper limb.pdf', sha: 'abc123', size: 1000 }
const seedNotes = async (store: any) => {
  await store.setNotesIndex([note])
  await store.setNoteText('abc123', ['Intro to the limb', 'The long thoracic nerve supplies serratus anterior. Injury gives a winged scapula.'])
}

test('a question finds the pages in your notes that cover it, and opens one', async () => {
  const { bank } = await renderApp({ initialRoute: 'bank', seed: seedNotes })
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`open question: ${bank[0].stem.slice(0, 20)}`, 'i') }))
  fireEvent.click(await screen.findByRole('button', { name: /find in my notes/i }))
  const hits = await screen.findByRole('list', { name: /pages in your notes/i })
  const hit = within(hits).getByRole('button', { name: /^upper limb, page 2$/i })
  fireEvent.click(hit)
  expect(await screen.findByRole('heading', { name: /upper limb/i })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /back to the bank/i }))
  expect(await screen.findByRole('heading', { name: /your bank/i })).toBeTruthy()
})

test('checking a question against a notes page records that page', async () => {
  const { bank, store } = await renderApp({ initialRoute: 'bank', seed: seedNotes })
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`open question: ${bank[0].stem.slice(0, 20)}`, 'i') }))
  fireEvent.click(await screen.findByRole('button', { name: /find in my notes/i }))
  fireEvent.click(await screen.findByRole('button', { name: /checked against upper limb, page 2/i }))
  await waitFor(async () => {
    const v = (await store.getEvents()).filter((e: any) => e.kind === 'verify').at(-1) as any
    expect(v).toMatchObject({ qid: bank[0].id, verified: true, source: { path: note.path, page: 2 } })
  })
})

test('with no searchable notes it says so', async () => {
  const { bank } = await renderApp({ initialRoute: 'bank' })
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`open question: ${bank[0].stem.slice(0, 20)}`, 'i') }))
  fireEvent.click(await screen.findByRole('button', { name: /find in my notes/i }))
  expect(await screen.findByText(/no pages in your notes mention this yet/i)).toBeTruthy()
})
