// Checks every file in the data repo. Run: DATA_DIR=../exam-bank-data npx vitest run tests/data
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, test } from 'vitest'
import { parseBank } from '../../src/csv/bank'
import { parseCases, parseCredits } from '../../src/csv/cases'
import { ask, startStation } from '../../src/osce/engine'
import { parseStation } from '../../src/osce/station'
import { REVEALABLE } from '../../src/domain/types'
import { checkRxCase, parseDrug, parseRxCase } from '../../src/rx/parse'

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
  const drugIds = new Set<string>()
  for (const f of files('rx/drugs', '.json')) {
    const r = parseDrug(readFileSync(f, 'utf-8'), relative(DIR!, f))
    if (!r.drug) problems.push(`${relative(DIR!, f)}: ${r.errors.join('; ')}`)
    else { if (drugIds.has(r.drug.id)) problems.push(`duplicate drug id ${r.drug.id}`); drugIds.add(r.drug.id) }
  }
  const rxIds = new Set<string>()
  for (const f of files('rx/cases', '.json')) {
    const r = parseRxCase(readFileSync(f, 'utf-8'), relative(DIR!, f))
    if (!r.rxCase) { problems.push(`${relative(DIR!, f)}: ${r.errors.join('; ')}`); continue }
    if (rxIds.has(r.rxCase.id)) problems.push(`duplicate rx case id ${r.rxCase.id}`)
    rxIds.add(r.rxCase.id)
    checkRxCase(r.rxCase, drugIds).forEach((p) => problems.push(`${relative(DIR!, f)}: ${p}`))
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

test.skipIf(!DIR)('no station uses an ambiguous single word as a trigger', async () => {
  const { AMBIGUOUS_SINGLE, normalize } = await import('../../src/osce/match')
  const banned = new Set(AMBIGUOUS_SINGLE.flatMap(normalize))
  const bad: string[] = []
  for (const f of files('osce', '.json')) {
    const st = parseStation(readFileSync(f, 'utf-8'), f).station!
    for (const i of st.items) for (const t of i.triggers) { const w = normalize(t); if (w.length === 1 && banned.has(w[0])) bad.push(`${st.id}/${i.id}: "${t}"`) }
  }
  expect(bad).toEqual([])
})

test.skipIf(!DIR)('known tricky questions reveal the right item (or not the wrong one)', async () => {
  const { matchItem } = await import('../../src/osce/match')
  const cases = JSON.parse(readFileSync('tests/fixtures/negatives.json', 'utf-8')) as { station: string; q: string; expect?: string; not?: string }[]
  const stations = new Map(files('osce', '.json').map((f) => { const s = parseStation(readFileSync(f, 'utf-8'), f).station!; return [s.id, s] }))
  const wrong: string[] = []
  for (const c of cases) {
    const got = matchItem(stations.get(c.station)!, c.q, new Set(), REVEALABLE).item?.id ?? null
    if (c.expect && got !== c.expect) wrong.push(`${c.station}: "${c.q}" → ${got} (expected ${c.expect})`)
    if (c.not && got === c.not) wrong.push(`${c.station}: "${c.q}" → ${got} (should not)`)
  }
  expect(wrong).toEqual([])
})

test.skipIf(!DIR)('every course lesson parses, matches its diagrams, and is verified with sources', async () => {
  const { checkLesson, parseLesson } = await import('../../src/course/parse')
  const { sanitizeSvg } = await import('../../src/course/svg')
  const problems: string[] = []
  const svgs = new Map(files('course/diagrams', '.svg').map((f) => [f.split('/').pop()!.replace(/\.svg$/, ''), readFileSync(f, 'utf-8')]))
  for (const [id, svg] of svgs) {
    if (!sanitizeSvg(svg)) problems.push(`diagram ${id}: not valid SVG`)
    if (/fill="#|stroke="#|fill="(?!none|var\()[a-z]/i.test(svg)) problems.push(`diagram ${id}: use var(--…) colors or none, not fixed colors`)
  }
  const ids = new Set<string>()
  for (const f of files('course/lessons', '.json')) {
    const at = relative(DIR!, f)
    const r = parseLesson(readFileSync(f, 'utf-8'), at)
    if (!r.lesson) { problems.push(`${at}: ${r.errors.join('; ')}`); continue }
    const l = r.lesson
    if (ids.has(l.id)) problems.push(`duplicate lesson id ${l.id}`)
    ids.add(l.id)
    if (!l.verified) problems.push(`${at}: not verified`)
    if (!l.sources.length) problems.push(`${at}: no sources`)
    checkLesson(l, svgs).forEach((p) => problems.push(`${at}: ${p}`))
  }
  expect(problems).toEqual([])
})
