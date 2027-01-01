import { fireEvent, screen, waitFor, within } from '@testing-library/preact'
import { expect, test, vi } from 'vitest'
import { GitHub } from '../../src/sync/github'
import { fakeGithub } from '../helpers/fakeGithub'
import { renderApp } from '../helpers/ui'

vi.mock('../../src/notes/pdf', () => ({
  openPdf: vi.fn(async (data: ArrayBuffer) => {
    const text = new TextDecoder().decode(data)
    if (!text.startsWith('%PDF')) throw new Error('Invalid PDF structure.')
    return { numPages: 3, pageSize: async () => ({ width: 600, height: 800 }), render: vi.fn(async () => {}), text: async (n: number) => `page ${n}`, destroy: vi.fn() }
  }),
}))

class IO { constructor(_cb: any) {} observe() {} disconnect() {} }
;(globalThis as any).IntersectionObserver = IO
;(globalThis as any).ResizeObserver = IO

async function setup(files: Record<string, string>) {
  const fake = fakeGithub(files)
  const gh = new GitHub('t', 'o', 'r', fake.fetch)
  const ctx = await renderApp({
    initialRoute: 'notes', github: gh,
    seed: async (store) => store.setNotesIndex(await gh.treeEntries().then((es) => es.filter((e) => e.path.startsWith('notes/')))),
  })
  return { ...ctx, fake, gh }
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

test('browse folders, make a folder, rename, move and delete', async () => {
  const { fake } = await setup({ 'notes/Pathology/Neoplasia.pdf': '%PDF-1', 'notes/Welcome.pdf': '%PDF-2' })
  await screen.findByRole('button', { name: /open folder pathology/i })
  expect(screen.getByText(/2 pdfs/i)).toBeTruthy()

  click(/new folder/i)
  fireEvent.input(screen.getByLabelText(/new folder in notes/i), { target: { value: 'Pharma' } })
  click(/^create$/i)
  await screen.findByRole('button', { name: /open folder pharma/i })
  expect(fake.files.has('notes/Pharma/.keep')).toBe(true)

  click(/more actions for welcome/i)
  fireEvent.click(screen.getByRole('menuitem', { name: /rename/i }))
  fireEvent.input(screen.getByLabelText(/rename welcome/i), { target: { value: 'Start here' } })
  click(/^rename$/i)
  await screen.findByRole('button', { name: /open start here/i })
  expect(fake.files.has('notes/Start here.pdf')).toBe(true)
  expect(fake.files.has('notes/Welcome.pdf')).toBe(false)

  click(/more actions for start here/i)
  fireEvent.click(screen.getByRole('menuitem', { name: /move/i }))
  fireEvent.click(screen.getByRole('button', { name: /^pharma$/i }))
  await waitFor(() => expect(fake.files.has('notes/Pharma/Start here.pdf')).toBe(true))

  click(/more actions for pathology/i)
  fireEvent.click(screen.getByRole('menuitem', { name: /delete/i }))
  expect(screen.getByText(/delete the folder pathology and the 1 file in it/i)).toBeTruthy()
  click(/^delete$/i)
  await waitFor(() => expect(screen.queryByRole('button', { name: /open folder pathology/i })).toBeNull())
  expect(fake.files.has('notes/Pathology/Neoplasia.pdf')).toBe(false)

  click(/open folder pharma/i)
  await screen.findByRole('button', { name: /open start here/i })
  expect(within(screen.getByRole('navigation', { name: /folder path/i })).getByText('Pharma')).toBeTruthy()
})

test('upload PDFs into the current folder, skipping files that are not PDFs', async () => {
  const { fake, store } = await setup({ 'notes/Micro/.keep': '' })
  click(await screen.findByRole('button', { name: /open folder micro/i }).then(() => /open folder micro/i))
  const input = await screen.findByLabelText(/choose pdf files/i)
  const pdf = new File(['%PDF-hello'], 'Bacteria.pdf', { type: 'application/pdf' })
  const doc = new File(['hi'], 'notes.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
  Object.defineProperty(input, 'files', { value: [pdf, doc] })
  fireEvent.change(input)
  await screen.findByText(/uploaded 1 file.*skipped: notes.docx isn't a pdf/i)
  expect(fake.files.get('notes/Micro/Bacteria.pdf')!.text).toBe('%PDF-hello')
  expect(screen.getByRole('button', { name: /open bacteria/i }).textContent).toMatch(/on this device/)
  expect((await store.noteBlobShas()).size).toBe(1)
})

test('opening a note downloads it once, shows pages and remembers the page', async () => {
  const { fake, store } = await setup({ 'notes/Renal.pdf': '%PDF-renal' })
  click(await screen.findByRole('button', { name: /open renal/i }).then(() => /open renal/i))
  await screen.findByText(/page 1 of 3/i)
  expect(screen.getAllByLabelText(/^page \d$/i)).toHaveLength(3)
  expect(fake.calls.filter((c) => c.path === '<git GET blobs>')).toHaveLength(1)
  fireEvent.input(screen.getByLabelText(/go to page/i), { target: { value: '3' } })
  fireEvent.submit(screen.getByLabelText(/go to page/i).closest('form')!)
  await screen.findByText(/page 3 of 3/i)
  await waitFor(async () => expect(Object.values((await store.getNotesLocal()).lastPage)).toEqual([3]), { timeout: 2000 })
  click(/back to notes/i)
  await screen.findByText(/opened today, page 3/i)
  click(/open renal/i)
  await screen.findByText(/page 3 of 3/i)
  expect(fake.calls.filter((c) => c.path === '<git GET blobs>')).toHaveLength(1)
})

test('a broken file shows a clear message', async () => {
  await setup({ 'notes/Broken.pdf': 'not a pdf' })
  click(await screen.findByRole('button', { name: /open broken/i }).then(() => /open broken/i))
  await screen.findByText(/invalid pdf/i)
})

test('without GitHub the notes screen explains how to connect', async () => {
  await renderApp({ initialRoute: 'notes' })
  await screen.findByText(/connect github in settings to upload/i)
  expect((screen.getByRole('button', { name: /upload pdfs/i }) as HTMLButtonElement).disabled).toBe(true)
})
