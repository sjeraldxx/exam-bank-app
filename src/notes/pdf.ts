/**
 * Thin wrapper over pdf.js. The library (about 1 MB) and its worker load only when a note is opened,
 * so the rest of the app stays fast. Uses the legacy build for older iPad Safari versions.
 */
export interface PdfDoc {
  numPages: number
  /** Page size in PDF points at scale 1. */
  pageSize(n: number): Promise<{ width: number; height: number }>
  /** Draws page n (1-based) into the canvas at the given CSS width. */
  render(n: number, canvas: HTMLCanvasElement, cssWidth: number): Promise<void>
  /** Plain text of page n. */
  text(n: number): Promise<string>
  /** Boxes around each match of the terms on page n, as fractions of the page (0–1), for highlighting. */
  find(n: number, terms: string[]): Promise<{ x: number; y: number; w: number; h: number }[]>
  /** Draws the invisible, selectable text over page n. Its size follows the --scale-factor CSS variable. */
  textLayer(n: number, container: HTMLElement): Promise<void>
  destroy(): void
}

export async function openPdf(data: ArrayBuffer): Promise<PdfDoc> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const { default: workerUrl } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise
  const tasks = new Map<HTMLCanvasElement, { cancel(): void }>()
  return {
    numPages: doc.numPages,
    async pageSize(n) {
      const v = (await doc.getPage(n)).getViewport({ scale: 1 })
      return { width: v.width, height: v.height }
    },
    async render(n, canvas, cssWidth) {
      tasks.get(canvas)?.cancel()
      const page = await doc.getPage(n)
      const base = page.getViewport({ scale: 1 })
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const vp = page.getViewport({ scale: (cssWidth / base.width) * dpr })
      canvas.width = Math.floor(vp.width)
      canvas.height = Math.floor(vp.height)
      canvas.style.width = `${cssWidth}px`
      canvas.style.height = `${Math.floor(vp.height / dpr)}px`
      const task = page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp })
      tasks.set(canvas, task)
      try {
        await task.promise
      } catch (e) {
        if ((e as Error)?.name !== 'RenderingCancelledException') throw e
      } finally {
        if (tasks.get(canvas) === task) tasks.delete(canvas)
      }
    },
    async text(n) {
      const c = await (await doc.getPage(n)).getTextContent()
      return c.items.map((i: any) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+/g, ' ').trim()
    },
    async find(n, terms) {
      if (!terms.length) return []
      const page = await doc.getPage(n)
      const vp = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const boxes: { x: number; y: number; w: number; h: number }[] = []
      for (const it of content.items as any[]) {
        if (!('str' in it) || !it.str) continue
        const f = fold(it.str)
        const [a, b, , , e, fy] = it.transform as number[]
        const fontH = Math.hypot(a, b) || it.height || 10
        const charW = (it.width || 0) / Math.max(1, it.str.length)
        for (const t of terms) {
          for (let i = f.indexOf(t); i >= 0; i = f.indexOf(t, i + t.length)) {
            // Item origin is its baseline in PDF space; convert both corners to the page viewport.
            const [x1, y1] = vp.convertToViewportPoint(e + i * charW, fy + fontH * 0.85)
            const [x2, y2] = vp.convertToViewportPoint(e + (i + t.length) * charW, fy - fontH * 0.25)
            boxes.push({ x: Math.min(x1, x2) / vp.width, y: Math.min(y1, y2) / vp.height, w: Math.abs(x2 - x1) / vp.width, h: Math.abs(y2 - y1) / vp.height })
          }
        }
      }
      return boxes
    },
    async textLayer(n, container) {
      const page = await doc.getPage(n)
      container.replaceChildren()
      const layer = new pdfjs.TextLayer({ textContentSource: await page.getTextContent(), container, viewport: page.getViewport({ scale: 1 }) })
      await layer.render()
    },
    destroy() {
      void doc.destroy()
    },
  }
}
