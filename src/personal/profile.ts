import type { Event, ProfileEvent } from '../domain/types'
import { displayName } from './greeting'

/** The latest name set on any device, cleaned for display. */
export function currentName(events: Event[]): string | undefined {
  let latest: ProfileEvent | undefined
  for (const e of events) if (e.kind === 'profile' && (!latest || e.at > latest.at)) latest = e
  return displayName(latest?.name)
}
