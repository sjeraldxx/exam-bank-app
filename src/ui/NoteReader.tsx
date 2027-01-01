import { useEffect, useRef, useState } from 'preact/hooks'
import { displayName, formatBytes } from '../notes/model'
import { openPdf, type PdfDoc } from '../notes/pdf'
import { SyncError } from '../sync/github'
import { extractPages, textChange } from '../notes/indexer'
import { findInPages, hasText, terms } from '../notes/text'
import { Icon } from './Icon'
import { useApp } from './state'

const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2, 2.5, 3] as const
/** Pages further than this from the screen have their canvas released, to save iPad memory. */
const KEEP_RENDERED = 3

export function NoteReader() {
  const { store, github, go, openNote, now } = useApp()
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
        startPage.current = Math.min(opened.numPages, openNote.page ?? local.lastPage[openNote.sha] ?? 1)
        setRatio(first.height / first.width)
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
        <button class="iconbtn" aria-label="Back to notes" onClick={() => go('notes')}><Icon name="back" /></button>
        <h2 class="reader-title" title={title}>{title}</h2>
        {doc && (
          <div class="reader-tools">
            <form class="page-jump" onSubmit={(e) => { e.preventDefault(); if (jump) goTo(Number(jump)); setJump('') }}>
              <label class="sr" for="pg">Go to page</label>
              <input id="pg" type="number" inputMode="numeric" min={1} max={doc.numPages} placeholder={String(page)} value={jump} onInput={(e) => setJump((e.target as HTMLInputElement).value)} />
              <span class="muted">/ {doc.numPages}</span>
            </form>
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
            <div key={n} class="pdf-page" data-page={n} style={{ width: `${cssWidth}px`, minHeight: `${Math.round(cssWidth * ratio)}px` }} aria-label={`Page ${n}`}>
              <canvas ref={(el) => { if (el) canvases.current.set(n, el); else canvases.current.delete(n) }} />
              {(boxes[n] ?? []).map((b, i) => (
                <span key={i} class={n === hitPage ? 'hl cur' : 'hl'} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />
              ))}
            </div>
          ))
        )}
      </div>
      {doc && <p class="reader-page" aria-live="polite">Page {page} of {doc.numPages}</p>}
    </section>
  )
}
