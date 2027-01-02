const ABBR: [RegExp, string][] = [[/\bn\b/g, 'nerve'], [/\ba\b/g, 'artery'], [/\bv\b/g, 'vein'], [/\bm\b/g, 'muscle'], [/\blig\b/g, 'ligament'], [/\bmm\b/g, 'muscles'], [/\bnn\b/g, 'nerves']]

const GREEK: Record<string, string> = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', κ: 'kappa', μ: 'mu' }
const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' }

/** Lowercase, no punctuation or hyphens, common abbreviations written out ("n." → "nerve"), numbers split from units ("2ml" → "2 ml") Roman numerals after type, grade, class or stage read as digits, and Greek letters written out ("β1" → "beta 1"). */
export function normalize(s: string): string {
  let t = s.toLowerCase().replace(/[αβγδκμ]/g, (g) => ` ${GREEK[g]} `).replace(/[-‐–]/g, '').replace(/[^a-z0-9\s]/g, ' ')
  t = t.replace(/\b(alpha|beta|gamma|delta|kappa|mu)(\d)/g, '$1 $2')
  t = t.replace(/(\d)([a-z])/g, '$1 $2')
  t = t.replace(/\b(type|grade|class|stage) (iv|iii|ii|i|v)\b/g, (_, w: string, r: string) => `${w} ${ROMAN[r]}`)
  t = t.replace(/\s+/g, ' ').trim()
  for (const [re, full] of ABBR) t = t.replace(re, full)
  return t
}

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

const digits = (s: string) => s.replace(/[^0-9]/g, '')

/** Close enough to count as a typo of `want`: same words in number and first letters, same digits, few letters off. */
function near(t: string, want: string): boolean {
  if (t === want) return true
  const tw = t.split(' ')
  const ww = want.split(' ')
  if (tw.length !== ww.length || tw.some((w, i) => w[0] !== ww[i][0])) return false
  if (digits(t) !== digits(want)) return false
  const allow = want.length <= 6 ? 1 : 2
  return Math.abs(t.length - want.length) <= allow && distance(t, want) <= allow
}

/**
 * Whether a typed answer means the right structure: exact after normalizing, or a small typo of the answer or an
 * alias (same words and first letters, same numbers). Anything that is, or is a typo of, a different known
 * structure or a listed wrong answer never counts, so "direct" is not "indirect" and L2 is not L1.
 */
export function matches(typed: string, answer: string, aliases: string[], others: string[] = []): boolean {
  const t = normalize(typed)
  if (!t) return false
  const rights = [answer, ...aliases].map(normalize)
  // Spaces don't count for an exact match: "acid-fast" (acidfast) is the same answer as "acid fast".
  const squash = (x: string) => x.replace(/ /g, '')
  if (rights.includes(t) || rights.some((r) => squash(r) === squash(t))) return true
  if (others.map(normalize).some((o) => near(t, o))) return false
  return rights.some((want) => near(t, want))
}
