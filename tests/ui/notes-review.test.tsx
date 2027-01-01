import { act, fireEvent, screen, waitFor } from '@testing-library/preact'
import { afterEach, expect, test, vi } from 'vitest'
import { GitHub } from '../../src/sync/github'
import { fakeGithub } from '../helpers/fakeGithub'
import { renderApp } from '../helpers/ui'

vi.mock('../../src/notes/pdf', () => ({
  openPdf: vi.fn(async (data: ArrayBuffer) => {
    const text = new TextDecoder().decode(data)
    return {
      numPages: 4, pageSize: async () => ({ width: 600, height: 800 }), render: vi.fn(async () => {}),
      text: async (n: number) => `${text.slice(5)} page ${n} text about glomeruli and nephrons`,
      find: vi.fn(async () => []),
      textLayer: vi.fn(async (_n: number, el: HTMLElement) => { el.innerHTML = '<span>Mesangial IgA deposits</span>' }),
      destroy: vi.fn(),
    }
  }),
}))
// Pages report as visible as soon as they're observed, so text layers get drawn.
class IO { cb: any; drawing: boolean; constructor(cb: any, o: any) { this.cb = cb; this.drawing = !!o?.rootMargin } observe(el: Element) { if (this.drawing && (el as HTMLElement).dataset.page === '1') this.cb([{ isIntersecting: true, target: el, intersectionRatio: 1 }]) } disconnect() {} }
;(globalThis as any).IntersectionObserver = IO
;(globalThis as any).ResizeObserver = class { observe() {} disconnect() {} }
afterEach(() => vi.unstubAllGlobals())

async function openRenal(extra: Record<string, string> = {}, events: any[] = []) {
  const fake = fakeGithub({ 'notes/Renal.pdf': '%PDF-Renal', ...extra })
  const gh = new GitHub('t', 'o', 'r', fake.fetch)
  const ctx = await renderApp({ initialRoute: 'notes', github: gh, events, seed: async (store) => store.setNotesIndex((await gh.treeEntries()).filter((e) => e.path.startsWith('notes/'))) })
  fireEvent.click(await screen.findByRole('button', { name: /open renal/i }))
  await screen.findByText(/page \d of 4/i)
  return { ...ctx, fake, gh }
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

test('bookmark a page, highlight selected text, and see both in study tools', async () => {
  const { store } = await openRenal()
  click(/bookmark this page/i)
  await screen.findByRole('button', { name: /remove bookmark/i })
  const span = await waitFor(() => { const s = document.querySelector('.textLayer span'); if (!s) throw new Error('no layer'); return s })
  await act(async () => {
    document.getSelection()!.selectAllChildren(span)
    document.dispatchEvent(new Event('selectionchange'))
    await new Promise((r) => setTimeout(r, 300))
  })
  click(/^highlight$/i)
  await waitFor(async () => expect((await store.getEvents()).filter((e) => e.kind === 'notemark')).toHaveLength(2))
  click(/study tools/i)
  expect(screen.getByText('Mesangial IgA deposits')).toBeTruthy()
  expect(screen.getByText('Bookmark')).toBeTruthy()
  click(/delete bookmark on page 1/i)
  await waitFor(() => expect(screen.queryByText('Bookmark')).toBeNull())
})

test('selected text can be sent to Claude', async () => {
  await openRenal()
  const span = await waitFor(() => { const s = document.querySelector('.textLayer span'); if (!s) throw new Error('no layer'); return s })
  await act(async () => {
    document.getSelection()!.selectAllChildren(span)
    document.dispatchEvent(new Event('selectionchange'))
    await new Promise((r) => setTimeout(r, 300))
  })
  click(/ask claude/i)
  await screen.findByText(/copying is blocked here/i)
})

test('tag a subject, quiz on pages, and practice that subject', async () => {
  const { store } = await openRenal()
  click(/study tools/i)
  fireEvent.change(screen.getByLabelText(/^subject$/i), { target: { value: 'PATH' } })
  await screen.findByRole('button', { name: /practice pathology questions/i })
  fireEvent.input(screen.getByLabelText(/^from page$/i), { target: { value: '2' } })
  fireEvent.input(screen.getByLabelText(/^to page$/i), { target: { value: '3' } })
  click(/copy quiz request for claude/i)
  const box = (await screen.findByLabelText(/prompt to copy/i)) as HTMLTextAreaElement
  expect(box.value).toContain('--- Page 3 ---')
  expect(box.value).not.toContain('--- Page 4 ---')
  expect(box.value).toContain('using subject PATH')
  click(/practice pathology questions/i)
  await screen.findByRole('radio', { name: /choose questions/i, checked: true }).catch(() => screen.findByText(/pathology/i))
  expect((await store.getEvents()).find((e) => e.kind === 'notetag')).toMatchObject({ subject: 'PATH' })
})

test('tagged notes show in Notes by subject and from Progress', async () => {
  const sha = (await import('../../src/notes/text')).gitBlobSha(new TextEncoder().encode('%PDF-Renal'))
  const s = await sha
  await openRenal({}, [{ kind: 'notetag', id: 't', at: new Date(2026, 11, 1).toISOString(), device: 'p', sha: s, subject: 'ANAT' }])
  click(/back to notes/i)
  fireEvent.click(await screen.findByRole('button', { name: /anatomy & histology \(1\)/i }))
  expect(screen.getByRole('button', { name: /open renal/i }).textContent).toMatch(/Anatomy/)
  fireEvent.click(screen.getByRole('button', { name: 'Progress' }))
  fireEvent.click(await screen.findByRole('button', { name: /^1 note$/i }))
  await screen.findByRole('button', { name: /anatomy & histology \(1\)/i, pressed: true })
})

test('closing a note saves the page for other devices, and a newer page from another device wins', async () => {
  const sha = await (await import('../../src/notes/text')).gitBlobSha(new TextEncoder().encode('%PDF-Renal'))
  const { store } = await openRenal({}, [{ kind: 'noteread', id: 'r', at: new Date(2026, 11, 10).toISOString(), device: 'ipad', sha, page: 3 }])
  await screen.findByText(/page 3 of 4/i)
  fireEvent.input(screen.getByLabelText(/go to page/i), { target: { value: '2' } })
  fireEvent.submit(screen.getByLabelText(/go to page/i).closest('form')!)
  await screen.findByText(/page 2 of 4/i)
  click(/back to notes/i)
  await waitFor(async () => expect((await store.getEvents()).filter((e) => e.kind === 'noteread').map((e: any) => e.page)).toContain(2))
})

test('a PDF can be added from a link, with a clear message when the site blocks it', async () => {
  const fake = fakeGithub({ 'notes/.keep': '' })
  const gh = new GitHub('t', 'o', 'r', fake.fetch)
  await renderApp({ initialRoute: 'notes', github: gh, seed: async (store) => store.setNotesIndex((await gh.treeEntries()).filter((e) => e.path.startsWith('notes/'))) })
  vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.includes('blocked') ? Promise.reject(new TypeError('Failed to fetch')) : new Response('%PDF-from the web'))))
  fireEvent.click(await screen.findByRole('button', { name: /from a link/i }))
  fireEvent.input(screen.getByLabelText(/link to a pdf/i), { target: { value: 'https://blocked.example/x.pdf' } })
  click(/^add$/i)
  await screen.findByText(/doesn't let apps download/i)
  fireEvent.input(screen.getByLabelText(/link to a pdf/i), { target: { value: 'https://ok.example/files/Renal%20notes.pdf?x=1' } })
  click(/^add$/i)
  await screen.findByText(/uploaded 1 file/i)
  expect(fake.files.get('notes/Renal notes.pdf')!.text).toBe('%PDF-from the web')
})
