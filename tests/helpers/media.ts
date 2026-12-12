// Controllable window.matchMedia for layout tests.
type L = (e: { matches: boolean }) => void
let wide = false
const listeners = new Set<{ q: string; fn: L }>()
export function installMedia(initialWide: boolean) {
  wide = initialWide
  listeners.clear()
  ;(window as any).matchMedia = (q: string) => ({
    get matches() { return q.includes('min-width: 900px') ? wide : false },
    media: q,
    addEventListener: (_: string, fn: L) => listeners.add({ q, fn }),
    removeEventListener: (_: string, fn: L) => { for (const l of listeners) if (l.fn === fn) listeners.delete(l) },
  })
}
export function setWide(v: boolean) {
  wide = v
  for (const l of [...listeners]) if (l.q.includes('min-width: 900px')) l.fn({ matches: v })
}
export function removeMedia() { delete (window as any).matchMedia }
