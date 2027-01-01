import { useEffect, useRef, useState } from 'preact/hooks'
import { displayName, formatBytes } from '../notes/model'
import { openPdf, type PdfDoc } from '../notes/pdf'
import { SyncError } from '../sync/github'
import { extractPages, textChange } from '../notes/indexer'
import { findInPages, hasText, terms } from '../notes/text'
import { lastReads, mergeRects, noteMarks, noteTags } from '../notes/marks'
import { copyText, notesQuizPrompt, passagePrompt } from '../claude/prompts'
import { newId } from '../events/log'
import { SUBJECT_CODES, SUBJECTS } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { Icon } from './Icon'
import { useApp } from './state'

const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2, 2.5, 3] as const
/** Pages further than this from the screen have their canvas released, to save iPad memory. */
const KEEP_RENDERED = 3

export function NoteReader() {
  const { store, github, go, openNote, now, data, record, setSetupPreset } = useApp()
  const [doc, setDoc] = useState<PdfDoc | null>(null)
  const [status, setStatus] = useState<string>('Opening…')
  const [error, setError] = useState<string | null>(null)
  const [ratio, setRatio] = useState(1.294) // A4 portrait until the first page is measured
  const [zoom, setZoom] = useState<number>(1)
  const [page, setPage] = useState(1)
  const [jump, setJump] = useState('')
  const [width, setWidth] = useState(600)
  const scroller = useRef<HTMLDivElement>(null)
  const canvases = useRef(new Map<number, HTMLCanvasElement>())
  const rendered = useRef(new Map<number, number>()) // page → css width it was drawn at
  const startPage = useRef(1)
  const [pages, setPages] = useState<string[] | null>(null)
  const [finding, setFinding] = useState(!!openNote?.query)
  const [q, setQ] = useState(openNote?.query ?? '')
  const [hit, setHit] = useState(0)
  const [pageW, setPageW] = useState(595)
  const [sel, setSel] = useState<{ page: number; text: string; rects: { x: number; y: number; w: number; h: number }[] } | null>(null)
  const [tools, setTools] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [quizFrom, setQuizFrom] = useState('')
  const [quizTo, setQuizTo] = useState('')
  const [quizN, setQuizN] = useState(10)
  const [fallback, setFallback] = useState<string | null>(null)
  const layers = useRef(new Map<number, HTMLDivElement>())
  const layered = useRef(new Set<number>())
  const openedAt = useRef(1)
  const [boxes, setBoxes] = useState<Record<number, { x: number; y: number; w: number; h: number }[]>>({})

  // Load: this device's copy, or download it once and keep it.
  useEffect(() => {
    if (!openNote) { go('notes'); return }
    let alive = true
    let opened: PdfDoc | null = null
    ;(async () => {
      try {
        let blob = await store.getNoteBlob(openNote.sha)
        if (!blob) {
          const gh = github()
          if (!gh) throw new Error("This note isn't on this device yet. Connect GitHub in Settings to download it.")
          const size = (await store.getNotesIndex()).find((n) => n.sha === openNote.sha)?.size
          setStatus(`Downloading${size ? ` ${formatBytes(size)}` : ''}…`)
          blob = await gh.getBlob(openNote.sha)
          await store.putNoteBlob(openNote.sha, blob)
        }
        setStatus('Opening…')
        const buf = await blob.arrayBuffer()
        opened = await openPdf(buf.slice(0))
        if (!alive) { opened.destroy(); return }
        const first = await opened.pageSize(1)
        const local = await store.getNotesLocal()
        const remote = lastReads(data?.events ?? []).get(openNote.sha)
        const localPage = local.lastPage[openNote.sha]
        const useRemote = remote && (!local.lastOpened[openNote.sha] || remote.at > local.lastOpened[openNote.sha])
        startPage.current = Math.min(opened.numPages, openNote.page ?? (useRemote ? remote!.page : localPage) ?? 1)
        openedAt.current = startPage.current
        setRatio(first.height / first.width)
        setPageW(first.width)
        setPage(startPage.current)
        setDoc(opened)
        await store.setNotesLocal({ lastOpened: { ...local.lastOpened, [openNote.sha]: now().toISOString() } })
        // Text for find-in-note: saved copy, or extract it now and save it for every device's search.
        const saved = (await store.getNotesText())[openNote.sha]
        if (saved) { if (alive) setPages(saved) }
        else {
          const got = await extractPages(buf)
          if (got && alive) {
            setPages(got)
            await store.setNoteText(openNote.sha, got)
            const gh = github()
            if (gh) void gh.commitChanges('notes: save text of 1 note for search', [textChange(openNote.sha, got)]).catch(() => store.setNoteText(openNote.sha, got))
          }
        }
      } catch (e) {
        if (!alive) return
        setError(e instanceof SyncError && e.kind === 'network' ? "You're offline and this note isn't downloaded on this device yet." : (e as Error).message || "This file couldn't be opened as a PDF.")
      }
    })()
    return () => { alive = false; opened?.destroy() }
  }, [openNote?.sha])

  // Fit-to-width base size, updated on rotation or resize.
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = () => setWidth(Math.max(240, Math.min(el.clientWidth - 24, 1100)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [doc])

  const cssWidth = Math.round(width * zoom)

  // Draw pages near the screen; release far ones; track the current page.
  useEffect(() => {
    if (!doc || !scroller.current) return
    const draw = (n: number) => {
      const c = canvases.current.get(n)
      if (!c || rendered.current.get(n) === cssWidth) return
      rendered.current.set(n, cssWidth)
      void doc.render(n, c, cssWidth).catch(() => rendered.current.delete(n))
      const layer = layers.current.get(n)
      if (layer && !layered.current.has(n)) { layered.current.add(n); void doc.textLayer(n, layer).catch(() => layered.current.delete(n)) }
    }
    const io = new IntersectionObserver((items) => {
      for (const it of items) {
        const n = Number((it.target as HTMLElement).dataset.page)
        if (it.isIntersecting) draw(n)
      }
      const visible = items.filter((x) => x.isIntersecting).map((x) => Number((x.target as HTMLElement).dataset.page))
      if (visible.length) {
        const mid = visible.sort((a, b) => a - b)[Math.floor(visible.length / 2)]
        for (const [n, c] of canvases.current) if (Math.abs(n - mid) > KEEP_RENDERED + visible.length && rendered.current.has(n)) { c.width = 0; c.height = 0; rendered.current.delete(n) }
      }
    }, { root: scroller.current, rootMargin: '800px 0px' })
    scroller.current.querySelectorAll('.pdf-page').forEach((el) => io.observe(el))
    const track = new IntersectionObserver((items) => {
      const best = items.filter((x) => x.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      if (best) setPage(Number((best.target as HTMLElement).dataset.page))
    }, { root: scroller.current, threshold: [0.25, 0.5, 0.75] })
    scroller.current.querySelectorAll('.pdf-page').forEach((el) => track.observe(el))
    return () => { io.disconnect(); track.disconnect() }
  }, [doc, cssWidth])

  // Open at the last page read.
  useEffect(() => {
    if (!doc) return
    requestAnimationFrame(() => scroller.current?.querySelector(`[data-page="${startPage.current}"]`)?.scrollIntoView?.({ block: "start" }))
  }, [doc])

  // Remember the page (debounced).
  useEffect(() => {
    if (!doc || !openNote) return
    const t = setTimeout(async () => {
      const l = await store.getNotesLocal()
      if (l.lastPage[openNote.sha] !== page) await store.setNotesLocal({ lastPage: { ...l.lastPage, [openNote.sha]: page } })
    }, 800)
    return () => clearTimeout(t)
  }, [page, doc])

  // Save where reading stopped for other devices, when the note is closed.
  const pageRef = useRef(page)
  pageRef.current = page
  useEffect(() => () => {
    if (openNote && doc && pageRef.current !== openedAt.current) void record([{ kind: 'noteread', id: newId(), at: now().toISOString(), device: data!.settings.device, sha: openNote.sha, page: pageRef.current }])
  }, [doc])

  // Text selection → highlight, explain or copy.
  useEffect(() => {
    if (!doc) return
    let t: ReturnType<typeof setTimeout>
    const onSel = () => {
      clearTimeout(t)
      t = setTimeout(() => {
        const s = document.getSelection()
        const text = s?.toString().trim() ?? ''
        if (!s || s.isCollapsed || !text || !s.rangeCount) { setSel(null); return }
        const range = s.getRangeAt(0)
        const pageEl = (range.startContainer.parentElement ?? null)?.closest('.pdf-page') as HTMLElement | null
        if (!pageEl || !scroller.current?.contains(pageEl)) { setSel(null); return }
        const box = pageEl.getBoundingClientRect()
        const rects = mergeRects((typeof range.getClientRects === 'function' ? [...(range.getClientRects() ?? [])] : []).map((r) => ({ x: (r.left - box.left) / box.width, y: (r.top - box.top) / box.height, w: r.width / box.width, h: r.height / box.height })))
        setSel({ page: Number(pageEl.dataset.page), text: text.slice(0, 2000), rects })
      }, 250)
    }
    document.addEventListener('selectionchange', onSel)
    return () => { document.removeEventListener('selectionchange', onSel); clearTimeout(t) }
  }, [doc])

  const marks = openNote ? noteMarks(data?.events ?? []).get(openNote.sha) ?? [] : []
  const subject = openNote ? noteTags(data?.events ?? []).get(openNote.sha) : undefined
  const bookmarked = marks.find((m) => m.type === 'bookmark' && m.page === page)
  const base = () => ({ id: newId(), at: now().toISOString(), device: data!.settings.device, sha: openNote!.sha })
  const saveHighlight = async () => {
    if (!sel) return
    await record([{ ...base(), kind: 'notemark', markId: newId(), type: 'highlight', page: sel.page, text: sel.text, rects: sel.rects }])
    document.getSelection()?.removeAllRanges()
    setSel(null)
  }
  const toggleBookmark = () => record([bookmarked
    ? { ...base(), kind: 'notemark', markId: bookmarked.markId, type: 'bookmark', page, deleted: true }
    : { ...base(), kind: 'notemark', markId: newId(), type: 'bookmark', page }])
  const removeMark = (markId: string, type: 'bookmark' | 'highlight', pg: number) => record([{ ...base(), kind: 'notemark', markId, type, page: pg, deleted: true }])
  const setSubject = (s: SubjectCode | null) => record([{ ...base(), kind: 'notetag', subject: s }])
  const copy = async (text: string, what: string) => {
    if (await copyText(text)) { setNote(`${what} copied. Paste it into a chat with Claude.`); setFallback(null) }
    else { setNote('Copying is blocked here. Select the text below and copy it.'); setFallback(text) }
  }
  const explain = async () => { if (sel) await copy(passagePrompt(title, sel.page, sel.text), 'Passage') }
  const quiz = async () => {
    if (!doc || !pages) return
    const a = Math.max(1, Math.min(doc.numPages, Number(quizFrom) || page))
    const b = Math.max(a, Math.min(doc.numPages, a + 9, Number(quizTo) || a))
    await copy(notesQuizPrompt(title, a, b, pages.slice(a - 1, b), quizN, subject), `Pages ${a}${b > a ? `–${b}` : ''}`)
  }

  const goTo = (n: number) => {
    if (!doc) return
    const p = Math.max(1, Math.min(doc.numPages, Math.round(n)))
    scroller.current?.querySelector(`[data-page="${p}"]`)?.scrollIntoView?.({ block: "start" })
    setPage(p)
  }
  const zoomBy = (dir: 1 | -1) => {
    const i = ZOOMS.findIndex((z) => z >= zoom - 0.001)
    const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + dir))]
    const keep = page
    setZoom(next)
    requestAnimationFrame(() => goTo(keep))
  }

  const matches = pages && q.trim() ? findInPages(pages, q) : []
  const total = matches.reduce((a, m) => a + m.hits, 0)
  // Which page the current hit is on: hits are numbered through the pages in order.
  const hitPage = (() => { let k = hit; for (const m of matches) { if (k < m.hits) return m.page; k -= m.hits } return matches[0]?.page })()
  useEffect(() => { setHit(0) }, [q])
  useEffect(() => { if (finding && hitPage) goTo(hitPage) }, [hitPage, finding, doc])
  // Highlight boxes for matched pages near the screen.
  useEffect(() => {
    if (!doc || !finding || !q.trim()) { setBoxes({}); return }
    const ts = terms(q)
    let alive = true
    const near = matches.filter((m) => Math.abs(m.page - page) <= 3).map((m) => m.page)
    void Promise.all(near.map(async (n) => [n, await doc.find(n, ts)] as const)).then((rs) => { if (alive) setBoxes(Object.fromEntries(rs)) })
    return () => { alive = false }
  }, [doc, finding, q, page, pages])
  const step = (d: 1 | -1) => total && setHit((hit + d + total) % total)

  const title = openNote ? displayName(openNote.path) : ''
  return (
    <section class="reader">
      <header class="reader-bar">
        <button class="iconbtn" aria-label={openNote?.back === 'quiz' ? 'Back to the question' : openNote?.back === 'bank' ? 'Back to the bank' : 'Back to notes'} onClick={() => go(openNote?.back ?? 'notes')}><Icon name="back" /></button>
        <h2 class="reader-title" title={title}>{title}</h2>
        {doc && (
          <div class="reader-tools">
            <form class="page-jump" onSubmit={(e) => { e.preventDefault(); if (jump) goTo(Number(jump)); setJump('') }}>
              <label class="sr" for="pg">Go to page</label>
              <input id="pg" type="number" inputMode="numeric" min={1} max={doc.numPages} placeholder={String(page)} value={jump} onInput={(e) => setJump((e.target as HTMLInputElement).value)} />
              <span class="muted">/ {doc.numPages}</span>
            </form>
            <button class={bookmarked ? 'iconbtn on' : 'iconbtn'} aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this page'} aria-pressed={!!bookmarked} onClick={() => void toggleBookmark()}><Icon name="flag" /></button>
            <button class={tools ? 'iconbtn on' : 'iconbtn'} aria-label="Study tools" aria-pressed={tools} onClick={() => { setTools(!tools); setNote(null); setFallback(null) }}><Icon name="sparkle" /></button>
            <button class={finding ? 'iconbtn on' : 'iconbtn'} aria-label="Find in note" aria-pressed={finding} onClick={() => setFinding(!finding)}><Icon name="search" /></button>
            <button class="iconbtn" aria-label="Zoom out" disabled={zoom <= ZOOMS[0]} onClick={() => zoomBy(-1)}><Icon name="minus" /></button>
            <button class="linkbtn zoom-val" aria-label="Fit to width" onClick={() => { const keep = page; setZoom(1); requestAnimationFrame(() => goTo(keep)) }}>{Math.round(zoom * 100)}%</button>
            <button class="iconbtn" aria-label="Zoom in" disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onClick={() => zoomBy(1)}><Icon name="plus" /></button>
          </div>
        )}
      </header>
      {finding && doc && (
        <form class="find-bar" role="search" onSubmit={(e) => { e.preventDefault(); step(1) }}>
          <input type="search" autoFocus placeholder="Find in this note" aria-label="Find in this note" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          <span class="muted find-count" aria-live="polite">
            {!pages ? 'Reading text…' : !hasText(pages) ? 'No searchable text (scanned PDF)' : q.trim() ? (total ? `${hit + 1} of ${total}` : 'No matches') : ''}
          </span>
          <button type="button" class="iconbtn" aria-label="Previous match" disabled={!total} onClick={() => step(-1)}><Icon name="back" /></button>
          <button type="submit" class="iconbtn" aria-label="Next match" disabled={!total}><Icon name="chevron" /></button>
          <button type="button" class="iconbtn" aria-label="Close find" onClick={() => { setFinding(false); setQ('') }}><Icon name="close" /></button>
        </form>
      )}
      <div class="reader-scroll" ref={scroller}>
        {error ? <p class="notice bad">{error}</p> : !doc ? <p class="muted reader-status" role="status">{status}</p> : (
          Array.from({ length: doc.numPages }, (_, i) => i + 1).map((n) => (
            <div key={n} class="pdf-page" data-page={n} style={{ width: `${cssWidth}px`, minHeight: `${Math.round(cssWidth * ratio)}px`, '--scale-factor': String(cssWidth / pageW) } as any} aria-label={`Page ${n}`}>
              <canvas ref={(el) => { if (el) canvases.current.set(n, el); else canvases.current.delete(n) }} />
              {marks.filter((m) => m.type === 'highlight' && m.page === n).flatMap((m) => (m.rects ?? []).map((b, i) => (
                <span key={`${m.markId}-${i}`} class="mark" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
              )))}
              {marks.some((m) => m.type === 'bookmark' && m.page === n) && <span class="page-flag" aria-label="Bookmarked"><Icon name="flag" size={16} /></span>}
              <div class="textLayer" ref={(el) => { if (el) layers.current.set(n, el); else layers.current.delete(n) }} />
              {(boxes[n] ?? []).map((b, i) => (
                <span key={i} class={n === hitPage ? 'hl cur' : 'hl'} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
              ))}
            </div>
          ))
        )}
      </div>
      {doc && !sel && !tools && <p class="reader-page" aria-live="polite">Page {page} of {doc.numPages}</p>}
      {sel && (
        <div class="sel-bar" role="toolbar" aria-label="Selected text">
          <button class="btn primary small" onClick={() => void saveHighlight()}>Highlight</button>
          <button class="btn ghost small" onClick={() => void explain()}><Icon name="sparkle" size={16} />Ask Claude</button>
          <button class="iconbtn" aria-label="Clear selection" onClick={() => { document.getSelection()?.removeAllRanges(); setSel(null) }}><Icon name="close" /></button>
          {note && !tools && <p class="muted small-note" role="status">{note}</p>}
        </div>
      )}
      {tools && doc && (
        <aside class="tools-sheet" aria-label="Study tools">
          <div class="ts-head"><h3>Study tools</h3><button class="iconbtn" aria-label="Close study tools" onClick={() => setTools(false)}><Icon name="close" /></button></div>
          <label class="field">
            Subject
            <select aria-label="Subject" value={subject ?? ''} onChange={(e) => void setSubject(((e.target as HTMLSelectElement).value || null) as SubjectCode | null)}>
              <option value="">Not tagged</option>
              {SUBJECT_CODES.map((c) => <option key={c} value={c}>{SUBJECTS[c].name}</option>)}
            </select>
          </label>
          {subject && <button class="btn ghost small" onClick={() => { setSetupPreset({ kind: 'filter', subjects: [subject] }); go('setup') }}>Practice {SUBJECTS[subject].name} questions</button>}

          <h4>Quiz me on these pages</h4>
          {!pages ? <p class="muted">Reading the text…</p> : !hasText(pages) ? <p class="muted">This PDF has no text to quiz from (it looks scanned).</p> : (
            <>
              <div class="quiz-range">
                <label class="field">From page<input type="number" inputMode="numeric" min={1} max={doc.numPages} placeholder={String(page)} value={quizFrom} onInput={(e) => setQuizFrom((e.target as HTMLInputElement).value)} /></label>
                <label class="field">To page<input type="number" inputMode="numeric" min={1} max={doc.numPages} placeholder={String(Math.max(page, Number(quizFrom) || page))} value={quizTo} onInput={(e) => setQuizTo((e.target as HTMLInputElement).value)} /></label>
                <label class="field">Questions<select aria-label="Questions" value={quizN} onChange={(e) => setQuizN(Number((e.target as HTMLSelectElement).value))}>{[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              </div>
              <p class="muted small-note">Up to 10 pages at a time. Claude writes the questions as rows you can add in Bank → Add questions.</p>
              <button class="btn primary small" onClick={() => void quiz()}><Icon name="copy" size={16} />Copy quiz request for Claude</button>
            </>
          )}
          {note && <p class="muted small-note" role="status">{note}</p>}
          {fallback && <textarea class="fallback" rows={5} readOnly value={fallback} aria-label="Prompt to copy" />}

          <h4>Bookmarks and highlights</h4>
          {marks.length === 0 ? <p class="muted">Tap the flag to bookmark a page. Select text to highlight it.</p> : (
            <ul class="marks-list">
              {marks.map((m) => (
                <li key={m.markId}>
                  <button class="linkbtn mk-main" onClick={() => { setTools(false); goTo(m.page) }}>
                    <span class="rh-page">p. {m.page}</span>
                    <span class={m.type === 'highlight' ? 'mk-text hl-text' : 'mk-text'}>{m.type === 'bookmark' ? 'Bookmark' : m.text}</span>
                  </button>
                  <button class="iconbtn" aria-label={`Delete ${m.type} on page ${m.page}`} onClick={() => void removeMark(m.markId, m.type, m.page)}><Icon name="close" size={18} /></button>
                </li>
              ))}
            </ul>
          )}
          {marks.some((m) => m.type === 'highlight') && (
            <button class="btn ghost small" onClick={() => void copy(`${title}: highlights\n\n` + marks.filter((m) => m.type === 'highlight').map((m) => `p. ${m.page}: ${m.text}`).join('\n'), 'Highlights')}><Icon name="copy" size={16} />Copy all highlights</button>
          )}
        </aside>
      )}
    </section>
  )
}
