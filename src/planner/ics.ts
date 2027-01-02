import { addDays } from '../domain/config'
import { dayPlan, type PlannerState } from './engine'
import { CATEGORY_LABEL, type Category } from './types'

const SKIP: Category[] = ['sleep', 'free']
/** The app already reminds you of these; 28 days of phone alarms for them is noise. */
const NO_ALARM: Category[] = ['meal', 'routine']

const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

/** Splits a line into pieces of at most 75 bytes, continuation lines starting with a space. */
function fold(line: string): string[] {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    const limit = out.length ? 74 : 75
    if (enc.encode(cur + ch).length > limit) { out.push(cur); cur = ch } else cur += ch
  }
  out.push(cur)
  return out.map((l, i) => (i ? ' ' + l : l))
}

/** Local date + minutes from midnight (may pass 1440) → 20270104T073000, no time zone (the phone's own). */
function stamp(date: string, minutes: number): string {
  const d = addDays(date, Math.floor(minutes / 1440))
  const m = minutes % 1440
  return `${d.replace(/-/g, '')}T${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`
}

/** Planned blocks for `days` days from `from`, as an iCalendar file a phone calendar can import. */
export function plannerIcs(s: PlannerState, from: string, days: number, dtstamp: string): string {
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Exam Bank//Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Exam Bank plan']
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i)
    for (const b of dayPlan(s, date).blocks) {
      if (b.source === 'template' && SKIP.includes(b.category)) continue
      out.push(
        'BEGIN:VEVENT',
        `UID:${date.replace(/-/g, '')}-${b.ref}@exam-bank`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${stamp(date, b.start)}`,
        `DTEND:${stamp(date, b.end)}`,
        `SUMMARY:${esc(b.title)}`,
        `CATEGORIES:${esc(CATEGORY_LABEL[b.category])}`,
      )
      if (b.course) out.push(`DESCRIPTION:${esc(b.course)}`)
      if (b.alert !== undefined && !NO_ALARM.includes(b.category)) out.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(b.title)}`, `TRIGGER:-PT${b.alert}M`, 'END:VALARM')
      out.push('END:VEVENT')
    }
  }
  out.push('END:VCALENDAR')
  return out.flatMap(fold).join('\r\n') + '\r\n'
}
