import type { Event, ProfileEvent } from '../domain/types'

/** The latest name set on any device, trimmed (shorten with displayName only where shown). */
export function currentName(events: Event[]): string | undefined {
  let latest: ProfileEvent | undefined
  for (const e of events) if (e.kind === 'profile' && (!latest || e.at > latest.at)) latest = e
  return latest?.name.trim() || undefined
}
