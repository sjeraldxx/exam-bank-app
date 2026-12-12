import { localDate } from '../domain/config'

export type Slot = 'morning' | 'afternoon' | 'evening' | 'late'

export function slotOf(d: Date): Slot {
  const h = d.getHours()
  if (h >= 5 && h < 12) return 'morning'
  if (h >= 12 && h < 18) return 'afternoon'
  if (h >= 18 && h < 22) return 'evening'
  return 'late'
}

/** FNV-1a hash → index in [0, n). Stable for the same key. */
export function seedIndex(key: string, n: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return n ? (h >>> 0) % n : 0
}

export function displayName(raw: string | undefined): string | undefined {
  const t = raw?.trim()
  if (!t) return undefined
  const chars = [...t]
  return chars.length > 30 ? chars.slice(0, 29).join('') + '…' : t
}

// {n} = ", Name" or "" ; lines end with their own punctuation.
const LINES: Record<Slot, string[]> = {
  morning: ['Good morning{n}', 'Good morning{n}', 'Maayong buntag{n}!', 'Rise and review{n}'],
  afternoon: ['Good afternoon{n}', 'Good afternoon{n}', 'Maayong hapon{n}!', 'Keep going{n}'],
  evening: ['Good evening{n}', 'Good evening{n}', 'Maayong gabii{n}!', 'Evening review{n}?'],
  late: ['Still up{n}?', 'Late-night study{n}?', 'Burning the midnight oil{n}?'],
}

export function greeting(name: string | undefined, d: Date): string {
  const slot = slotOf(d)
  const list = LINES[slot]
  const line = list[seedIndex(`${localDate(d)}|${slot}|greet`, list.length)]
  const n = displayName(name)
  return line.replace('{n}', n ? `, ${n}` : '')
}
