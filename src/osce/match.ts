import type { Section, Station, StationItem } from '../domain/types'

/** Bisaya / Tagalog / informal words → the English word the triggers use. */
export const SYNONYMS: Record<string, string> = {
  hurt: 'pain', hurts: 'pain', ache: 'pain', aches: 'pain', sakit: 'pain', masakit: 'pain', kasakit: 'pain', nagsakit: 'pain',
  asa: 'where', saan: 'where', diin: 'where',
  'kanus-a': 'when', kanusa: 'when', kailan: 'when', kanuman: 'when',
  nagsugod: 'start', sugod: 'start', nagsimula: 'start', simula: 'start', began: 'start', begin: 'start', begun: 'start',
  ubo: 'cough', inubo: 'cough', hilanat: 'fever', lagnat: 'fever', init: 'fever',
  tambal: 'medicine', gamot: 'medicine', meds: 'medicine', medicines: 'medicine', medication: 'medicine', medications: 'medicine',
  kaon: 'eat', kain: 'eat', nikaon: 'eat', suka: 'vomit', nagsuka: 'vomit', gisuka: 'vomit', threw: 'vomit',
  hangak: 'breath', hingal: 'breath', ginhawa: 'breath', breathless: 'breath',
  singot: 'sweat', pawis: 'sweat', sweaty: 'sweat', lipong: 'dizzy', hilo: 'dizzy', nahilo: 'dizzy',
  altapresyon: 'hypertension', yosi: 'cigarette', sigarilyo: 'cigarette', pamilya: 'family',
  ihi: 'urine', pag_ihi: 'urine', dugo: 'blood', tiyan: 'abdomen', tiyan_sakit: 'abdomen', belly: 'abdomen', stomach: 'abdomen',
  ulo: 'head', dughan: 'chest', dibdib: 'chest', likod: 'back', bukton: 'arm', braso: 'arm',
  okay: 'ok', tummy: 'abdomen',
}

function stem(w: string): string {
  if (w.length < 5 || /\d/.test(w)) return w
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y'
  for (const end of ['ing', 'ed', 'es']) if (w.endsWith(end) && w.length - end.length >= 3) return w.slice(0, -end.length)
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  if (w.endsWith('e')) return w.slice(0, -1)
  return w
}

function mapWord(raw: string): string[] {
  if (SYNONYMS[raw]) return [stem(SYNONYMS[raw])]
  if (raw.includes('-')) return raw.split('-').filter(Boolean).flatMap(mapWord)
  const s = stem(raw)
  return [SYNONYMS[s] ? stem(SYNONYMS[s]) : s]
}

/** Lower-case, strip punctuation, map Bisaya/Tagalog words, light stemming. */
export function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\- ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .flatMap(mapWord)
}

/**
 * Best item whose trigger words are all in the question. Longer triggers win;
 * among equals an unrevealed item wins, then the item listed first.
 */
export function matchItem(station: Station, text: string, revealed: Set<string>, sections: Section[]): { item: StationItem | null; repeat: boolean } {
  const words = new Set(normalize(text))
  let best: { item: StationItem; score: number; rank: number } | null = null
  station.items.forEach((item, order) => {
    if (!sections.includes(item.section) || !item.triggers.length) return
    let score = 0
    for (const t of item.triggers) {
      const tw = normalize(t)
      if (tw.length && tw.every((w) => words.has(w))) score = Math.max(score, tw.length)
    }
    if (!score) return
    const rank = (revealed.has(item.id) ? 1 : 0) * 1000 + order
    if (!best || score > best.score || (score === best.score && rank < best.rank)) best = { item, score, rank }
  })
  const b = best as { item: StationItem } | null
  return b ? { item: b.item, repeat: revealed.has(b.item.id) } : { item: null, repeat: false }
}
