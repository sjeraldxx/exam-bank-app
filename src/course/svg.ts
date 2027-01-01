const ELEMENTS = new Set(['svg', 'g', 'path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse', 'text', 'tspan', 'title', 'defs', 'marker', 'use'])
const ATTRS = new Set([
  'viewBox', 'xmlns', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'dx', 'dy',
  'fill', 'fill-opacity', 'opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity',
  'transform', 'class', 'data-part', 'data-label', 'data-group', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline',
  'marker-start', 'marker-end', 'marker-mid', 'markerWidth', 'markerHeight', 'refX', 'refY', 'orient', 'markerUnits', 'id', 'preserveAspectRatio',
])

/**
 * Keeps only drawing elements and attributes from a diagram file, so nothing in a synced SVG can run code or load
 * anything from elsewhere. Returns '' when the file isn't valid SVG.
 */
export function sanitizeSvg(svg: string): string {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.nodeName !== 'svg' || doc.getElementsByTagName('parsererror').length) return ''
  const clean = (el: Element) => {
    // Only elements and text survive: comments, processing instructions and CDATA can turn into live HTML later.
    for (const node of [...el.childNodes]) {
      if (node.nodeType === 3) continue
      if (node.nodeType !== 1 || !ELEMENTS.has(node.nodeName)) { node.parentNode?.removeChild(node); continue }
      clean(node as Element)
    }
    for (const a of [...el.attributes]) {
      const keep = ATTRS.has(a.name) || ((a.name === 'href' || a.name === 'xlink:href') && a.value.startsWith('#'))
      if (!keep || /url\(\s*['"]?(?!#)/i.test(a.value) || /javascript:/i.test(a.value)) el.removeAttribute(a.name)
    }
  }
  clean(root)
  return new XMLSerializer().serializeToString(root)
}
