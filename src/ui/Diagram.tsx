import { useEffect, useMemo, useRef } from 'preact/hooks'
import { sanitizeSvg } from '../course/svg'
import type { DiagramSpec } from '../course/types'

export type DiagramMode = 'study' | 'hide' | 'build' | 'highlight'

/**
 * A lesson diagram. study: every label shown. hide: labels hidden except `revealed`. build: only groups 1..`shown`
 * are drawn. highlight: labels hidden and `part` emphasized (for "what is this?").
 */
export function Diagram({ spec, svg, mode, revealed = [], shown = 0, part, onPart }: {
  spec: DiagramSpec; svg: string; mode: DiagramMode; revealed?: string[]; shown?: number; part?: string; onPart?: (id: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const html = useMemo(() => sanitizeSvg(svg), [svg])
  // Insert the cleaned drawing as DOM nodes; it never goes back through an HTML parser.
  useEffect(() => {
    const root = box.current
    if (!root) return
    root.replaceChildren()
    if (!html) return
    const svgEl = new DOMParser().parseFromString(html, 'image/svg+xml').documentElement
    root.appendChild(document.importNode(svgEl, true))
  }, [html])
  useEffect(() => {
    const root = box.current
    if (!root) return
    root.querySelectorAll('[data-label]').forEach((el) => {
      const id = el.getAttribute('data-label')!
      const hide = (mode === 'hide' && !revealed.includes(id)) || mode === 'highlight'
      el.classList.toggle('dl-hidden', hide)
    })
    root.querySelectorAll('[data-part]').forEach((el) => {
      const id = el.getAttribute('data-part')!
      el.classList.toggle('dp-on', (mode === 'highlight' && id === part) || (mode === 'hide' && revealed.includes(id)))
    })
    root.querySelectorAll('[data-group]').forEach((el) => {
      const n = Number(el.getAttribute('data-group'))
      el.classList.toggle('dg-hidden', mode === 'build' && n > shown)
      el.classList.toggle('dg-new', mode === 'build' && n === shown)
    })
  }, [html, mode, revealed.join('|'), shown, part])
  if (!html) return <p class="notice">This diagram couldn't be shown. Sync again, and if it stays, the file needs fixing.</p>
  return (
    <div
      ref={box}
      class={`diagram mode-${mode}`}
      role="img"
      aria-label={spec.title}
      onClick={(e) => {
        const id = (e.target as Element).closest?.('[data-part]')?.getAttribute('data-part')
        if (id && onPart) onPart(id)
      }}
    />
  )
}
