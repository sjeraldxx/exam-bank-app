import type { OsceEvent, Station } from '../domain/types'
import { newId } from '../events/log'

const toB64 = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/(.{76})/g, '$1\n')
}

/** Text to paste into a Claude chat: rules in plain words, the script base64-encoded so the student doesn't read it. */
export function claudePrompt(station: Station): string {
  const { file: _file, ...data } = station
  return [
    `Let's run an OSCE practice station. You play the standardized patient, then the examiner.`,
    ``,
    `Rules for you:`,
    `1. Decode the station below silently. Never show, quote or summarize it until grading.`,
    `2. Introduce nothing. Start by saying only the patient's opening line, in character.`,
    `3. Answer as the patient using only facts in the script's item responses, in English with some natural Bisaya, matching the patient's demeanor. Do not volunteer information that wasn't asked. If I ask something the script doesn't cover, give a brief, plausible answer that changes nothing important, or say you don't know.`,
    `4. When I say I'm examining or ordering a test, give only the matching scripted finding; if none exists, say it is normal or not available.`,
    `5. Keep the station timed at ${station.minutes} minutes of my messages; remind me once when about 1 minute is left.`,
    `6. When I type "end", step out of character. Ask me for my assessment and plan if I haven't given them. Then grade me against every checklist item (met / not met), flag critical items I missed, give a percentage score (items met ÷ all items), a global rating 1–5, and 3 specific things to do better. Finally list the expected assessment and plan.`,
    ``,
    `Station: ${station.title} (${station.ward}, ${station.type}). My task: ${station.brief}`,
    ``,
    `BEGIN STATION (base64)`,
    toB64(JSON.stringify(data)),
    `END STATION`,
  ].join('\n')
}

export function claudeScoreEvent(station: Station, score: number, criticalMissed: string[], nowIso: string, device: string): OsceEvent {
  return {
    kind: 'osce', id: newId(), at: nowIso, device, stationId: station.id, ward: station.ward, type: station.type, mode: 'claude',
    items: {}, score: Math.min(1, Math.max(0, score)), criticalMissed, global: 0, secondsUsed: 0,
  }
}
