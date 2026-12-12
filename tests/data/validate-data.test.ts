// Checks every file in the data repo. Run: DATA_DIR=../exam-bank-data npx vitest run tests/data
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from 'vitest'
import { parseBank } from '../../src/csv/bank'
import { parseCases, parseCredits } from '../../src/csv/cases'
import { ask, startStation } from '../../src/osce/engine'
import { parseStation } from '../../src/osce/station'
import { REVEALABLE } from '../../src/domain/types'

const DIR = process.env.DATA_DIR
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const files = (sub: string, ext: string) => { try { return walk(join(DIR!, sub)).filter((f) => f.endsWith(ext)) } catch { return [] } }

test.skipIf(!DIR)('every question, case, credit and station file is valid', () => {
  const problems: string[] = []
  const ids = new Set<string>()
  const media = new Set<string>()
  for (const f of files('questions', '.csv')) {
    const r = parseBank(readFileSync(f, 'utf-8'), relative(DIR!, f), new Set(), Math.random, true)
    r.errors.forEach((e) => problems.push(`${relative(DIR!, f)} row ${e.row}: ${e.message}`))
    r.questions.forEach((q) => { if (ids.has(q.id)) problems.push(`duplicate id ${q.id}`); ids.add(q.id); q.media.forEach((m) => media.add(m)) })
  }
  for (const f of files('cases', '.csv')) parseCases(readFileSync(f, 'utf-8'), f).errors.forEach((e) => problems.push(`${relative(DIR!, f)} row ${e.row}: ${e.message}`))
  const credits = files('media', 'credits.csv').length ? parseCredits(readFileSync(join(DIR!, 'media/credits.csv'), 'utf-8')) : { credits: new Map(), errors: [] }
  credits.errors.forEach((e) => problems.push(`credits row ${e.row}: ${e.message}`))
  const stationIds = new Set<string>()
  for (const f of files('osce', '.json')) {
    const r = parseStation(readFileSync(f, 'utf-8'), relative(DIR!, f))
    if (!r.station) problems.push(`${relative(DIR!, f)}: ${r.errors.join('; ')}`)
    else {
      if (stationIds.has(r.station.id)) problems.push(`duplicate station id ${r.station.id}`)
      stationIds.add(r.station.id)
      r.station.media.forEach((m) => media.add(m))
      r.station.items.forEach((i) => i.media.forEach((m) => media.add(m)))
    }
  }
  for (const m of media) {
    try { statSync(join(DIR!, m)) } catch { problems.push(`missing image ${m}`) }
    if (!credits.credits.has(m)) problems.push(`image without credit ${m}`)
  }
  expect(problems).toEqual([])
})

test.skipIf(!DIR)('natural clerk questions reach at least 80% of each station\'s revealable items', () => {
  const probes = JSON.parse(readFileSync('tests/fixtures/probes.json', 'utf-8')) as Record<string, string[]>
  const report: string[] = []
  for (const f of files('osce', '.json')) {
    const st = parseStation(readFileSync(f, 'utf-8'), f).station!
    let s = startStation(st, Date.now(), 'app')
    for (const q of probes[st.id] ?? []) s = ask(s, st, q, Date.now()).state
    const revealable = st.items.filter((i) => REVEALABLE.includes(i.section))
    const hit = revealable.filter((i) => s.revealed.includes(i.id)).length
    if (hit / revealable.length < 0.8) report.push(`${st.id}: ${hit}/${revealable.length} — missed ${revealable.filter((i) => !s.revealed.includes(i.id)).map((i) => i.id).join(', ')}`)
  }
  expect(report).toEqual([])
})
