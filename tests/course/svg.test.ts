import { expect, it } from 'vitest'
import { sanitizeSvg } from '../../src/course/svg'
import { SVG } from '../helpers/course'

it('strips scripts, event handlers, foreignObject and external links but keeps part tags', () => {
  const dirty = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script>
    <rect data-part="a" onclick="alert(2)" x="1" y="1" width="2" height="2" fill="none" stroke="var(--ink)"/>
    <foreignObject><div>hi</div></foreignObject><a href="http://evil"><text>x</text></a>
    <use href="#ok"/><use href="http://evil#x"/><text data-label="a" style="fill:red">A</text></svg>`
  const out = sanitizeSvg(dirty)
  expect(out).not.toMatch(/script|onclick|foreignObject|evil|style=/i)
  expect(out).toContain('data-part="a"')
  expect(out).toContain('data-label="a"')
  expect(out).toContain('href="#ok"')
  expect(out).toContain('viewBox="0 0 10 10"')
})

it('keeps a clean diagram intact', () => {
  const out = sanitizeSvg(SVG)
  expect(out.match(/data-part=/g)).toHaveLength(3)
  expect(out.match(/data-group=/g)).toHaveLength(3)
  expect(out).toContain('External oblique')
})

it('returns an empty drawing for broken svg', () => {
  expect(sanitizeSvg('<svg><rect')).toBe('')
})

it('drops comments and processing instructions that would turn into live HTML', () => {
  for (const dirty of [
    '<svg xmlns="http://www.w3.org/2000/svg"><!--><img src=x onerror=alert(1)>--></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><?x ><img src=x onerror=alert(1)>?></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><text data-label="a">A<!--><img src=x onerror=alert(1)>--></text></svg>',
  ]) {
    const out = sanitizeSvg(dirty)
    expect(out).not.toMatch(/<!--|<\?|onerror|<img/i)
    const box = document.createElement('div')
    box.innerHTML = out
    expect(box.querySelector('img')).toBeNull()
  }
})
