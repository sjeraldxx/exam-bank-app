const ABBR: [RegExp, string][] = [[/\bn\b/g, 'nerve'], [/\ba\b/g, 'artery'], [/\bv\b/g, 'vein'], [/\bm\b/g, 'muscle'], [/\blig\b/g, 'ligament'], [/\bmm\b/g, 'muscles'], [/\bnn\b/g, 'nerves']]

/** Lowercase, no punctuation or hyphens, common abbreviations written out ("n." → "nerve"). */
export function normalize(s: string): string {
  let t = s.toLowerCase().replace(/[-‐–]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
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

/**
 * Whether a typed answer means the right structure: exact after normalizing, or within a small typo allowance
 * (1 letter for short answers, 2 for longer ones). Typing the exact name of a different known structure never counts.
 */
export function matches(typed: string, answer: string, aliases: string[], others: string[] = []): boolean {
  const t = normalize(typed)
  if (!t) return false
  const wrong = new Set(others.map(normalize))
  if (wrong.has(t)) return false
  return [answer, ...aliases].map(normalize).some((want) => {
    if (t === want) return true
    const allow = want.length <= 6 ? 1 : 2
    return Math.abs(t.length - want.length) <= allow && distance(t, want) <= allow
  })
}
