import type { Event, NoteMarkEvent, SubjectCode } from '../domain/types'

export interface Mark { markId: string; type: 'bookmark' | 'highlight'; page: number; text?: string; rects?: NoteMarkEvent['rects']; at: string }

/** Live bookmarks and highlights per note sha (deleted ones dropped), in page order. */
export function noteMarks(events: Event[]): Map<string, Mark[]> {
  const latest = new Map<string, NoteMarkEvent>()
  for (const e of events) if (e.kind === 'notemark') {
    const prev = latest.get(e.markId)
    // On a timestamp tie a deletion wins, so a mark never comes back by accident.
    if (!prev || prev.at < e.at || (prev.at === e.at && (e.deleted || !prev.deleted))) latest.set(e.markId, e)
  }
  const out = new Map<string, Mark[]>()
  for (const e of latest.values()) {
    if (e.deleted) continue
    const m: Mark = { markId: e.markId, type: e.type, page: e.page, text: e.text, rects: e.rects, at: e.at }
    out.set(e.sha, [...(out.get(e.sha) ?? []), m])
  }
  for (const list of out.values()) list.sort((a, b) => a.page - b.page || (a.rects?.[0]?.y ?? 0) - (b.rects?.[0]?.y ?? 0) || a.at.localeCompare(b.at))
  return out
}

/** Subject tag per note sha. */
export function noteTags(events: Event[]): Map<string, SubjectCode> {
  const latest = new Map<string, { at: string; subject: SubjectCode | null }>()
  for (const e of events) if (e.kind === 'notetag') {
    const prev = latest.get(e.sha)
    if (!prev || prev.at <= e.at) latest.set(e.sha, { at: e.at, subject: e.subject })
  }
  return new Map([...latest].filter(([, v]) => v.subject).map(([k, v]) => [k, v.subject!]))
}

/** Last page read per note sha, from any device. */
export function lastReads(events: Event[]): Map<string, { page: number; at: string }> {
  const out = new Map<string, { page: number; at: string }>()
  for (const e of events) if (e.kind === 'noteread') {
    const prev = out.get(e.sha)
    if (!prev || prev.at <= e.at) out.set(e.sha, { page: e.page, at: e.at })
  }
  return out
}

/** Merges rectangles on the same line so a highlight reads as one band per line. */
export function mergeRects(rects: { x: number; y: number; w: number; h: number }[]) {
  const sorted = [...rects].filter((r) => r.w > 0.002 && r.h > 0.002).sort((a, b) => a.y - b.y || a.x - b.x)
  const out: typeof sorted = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && Math.abs(last.y - r.y) < last.h * 0.5 && r.x <= last.x + last.w + 0.02) {
      const right = Math.max(last.x + last.w, r.x + r.w)
      last.x = Math.min(last.x, r.x); last.w = right - last.x
      last.h = Math.max(last.h, r.h)
    } else out.push({ ...r })
  }
  return out
}
