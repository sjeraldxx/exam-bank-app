import { describe, expect, it } from 'vitest'
import type { Event } from '../../src/domain/types'
import { fromJsonl, toJsonl } from '../../src/events/log'
import { currentName } from '../../src/personal/profile'

const prof = (device: string, at: string, name: string) => ({ kind: 'profile', id: device + at, at, device, name }) as Event

describe('currentName', () => {
  it('takes the latest name across devices', () =>
    expect(currentName([prof('ipad', '2026-12-12T11:00:00Z', 'Rey'), prof('iphone', '2026-12-12T10:00:00Z', 'Ana')])).toBe('Rey'))
  it('treats a blank latest name as no name', () =>
    expect(currentName([prof('iphone', '2026-12-12T10:00:00Z', 'Ana'), prof('iphone', '2026-12-12T12:00:00Z', '   ')])).toBeUndefined())
  it('is undefined with no profile events', () => expect(currentName([])).toBeUndefined())
  it('survives the synced log format', () => expect(fromJsonl(toJsonl([prof('iphone', '2026-12-12T10:00:00Z', 'Ana')]))[0].kind).toBe('profile'))
})

describe('long names', () => {
  it('keeps the full name in data; shortening is only for display', () => {
    const long = 'Maria Clarissa Josephine Bautista-Dela Cruz'
    expect(currentName([prof('iphone', '2026-12-12T10:00:00Z', long)])).toBe(long)
  })
})
