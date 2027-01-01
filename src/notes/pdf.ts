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
    destroy() {
      void doc.destroy()
    },
  }
}
