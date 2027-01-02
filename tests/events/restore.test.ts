import { describe, expect, it } from 'vitest'
import { restorable } from '../../src/events/log'
import type { Event } from '../../src/domain/types'

const e = (id: string): Event => ({ id, at: '2027-01-01T00:00:00Z', device: 'd', kind: 'checkin', date: '2027-01-01' }) as Event

describe('restorable', () => {
  it('keeps only events this device does not have', () => {
    expect(restorable([e('a'), e('b')], [e('b'), e('c'), e('c')]).map((x) => x.id)).toEqual(['c'])
  })
  it('returns nothing when the backup is already here', () => {
    expect(restorable([e('a')], [e('a')])).toEqual([])
  })
})
