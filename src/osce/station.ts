import { COMMONNESS, REVEALABLE, SECTIONS, STATION_TYPES, WARDS, type Station, type StationItem } from '../domain/types'

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const mediaOk = (m: string) => /^media\/[^\s]+$/.test(m) && !m.includes('..')

/** Parse and validate one station file. Any error → station is null (the app skips it and reports why). */
export function parseStation(text: string, file: string): { station: Station | null; errors: string[] } {
  let j: any
  try {
    j = JSON.parse(text.replace(/^﻿/, ''))
  } catch (e) {
    return { station: null, errors: [`Not valid JSON: ${(e as Error).message}`] }
  }
  const errors: string[] = []
  const need = (cond: boolean, msg: string) => { if (!cond) errors.push(msg) }
  need(!!str(j?.id), 'id is missing')
  need(WARDS.includes(j?.ward), `ward must be one of ${WARDS.join(', ')}`)
  need(STATION_TYPES.includes(j?.type), `type must be one of ${STATION_TYPES.join(', ')}`)
  need(COMMONNESS.includes(j?.commonness), `commonness must be one of ${COMMONNESS.join(', ')}`)
  need(!!str(j?.title), 'title is missing')
  need(!!str(j?.brief), 'brief is missing')
  need(!!str(j?.patient?.opening), 'patient.opening is missing')
  const items: StationItem[] = []
  const ids = new Set<string>()
  for (const raw of Array.isArray(j?.items) ? j.items : []) {
    const id = str(raw?.id)
    if (!id) { errors.push('an item has no id'); continue }
    if (ids.has(id)) errors.push(`duplicate item id ${id}`)
    ids.add(id)
    if (!SECTIONS.includes(raw?.section)) errors.push(`item ${id}: section must be one of ${SECTIONS.join(', ')}`)
    const it: StationItem = {
      id, section: raw.section, label: str(raw.label), critical: raw.critical === true,
      triggers: strs(raw.triggers), response: str(raw.response), media: strs(raw.media),
    }
    if (!it.label) errors.push(`item ${id}: label is missing`)
    if (REVEALABLE.includes(it.section)) {
      if (!it.triggers.length) errors.push(`item ${id}: needs at least one trigger`)
      if (!it.response) errors.push(`item ${id}: needs a response`)
    }
    for (const m of it.media) if (!mediaOk(m)) errors.push(`item ${id}: bad media path ${m}`)
    items.push(it)
  }
  need(items.length > 0, 'station has no items')
  need(items.some((i) => i.critical), 'station needs at least one critical item')
  const media = strs(j?.media)
  for (const m of media) if (!mediaOk(m)) errors.push(`bad media path ${m}`)
  if (errors.length) return { station: null, errors }
  const minutes = Number(j.minutes) > 0 ? Number(j.minutes) : 8
  return {
    station: {
      id: str(j.id), ward: j.ward, type: j.type, commonness: j.commonness, title: str(j.title), minutes, brief: str(j.brief),
      patient: { name: str(j.patient?.name), age: Number(j.patient?.age) || 0, sex: j.patient?.sex === 'F' ? 'F' : 'M', opening: str(j.patient?.opening), demeanor: str(j.patient?.demeanor) },
      items, fallback: str(j.fallback) || "Sorry Doc, I don't understand — can you ask it another way?",
      expected: { assessment: strs(j.expected?.assessment), plan: strs(j.expected?.plan) },
      teaching: str(j.teaching), media, sources: str(j.sources), verified: j.verified === true, file,
    },
    errors: [],
  }
}
