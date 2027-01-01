import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { applyChanges, deletePlan, displayName, formatBytes, freePath, listFolder, movePlan, nameProblem, newFolderPlan, noteFiles, renamePlan, type NoteFile } from '../../src/notes/model'
import { GitHub } from '../../src/sync/github'
import { openStore } from '../../src/store/db'
import { sync } from '../../src/sync/sync'
import { fakeGithub } from '../helpers/fakeGithub'

const f = (path: string, sha = path, size = 100): NoteFile => ({ path, sha, size })
const repo = [
  f('notes/Pathology/Neoplasia.pdf', 'a', 1000),
  f('notes/Pathology/Inflammation.pdf', 'b', 2000),
  f('notes/Pathology/Renal/GN.pdf', 'c', 500),
  f('notes/Pharma/.keep', 'k', 0),
  f('notes/Welcome.pdf', 'd', 50),
  f('notes/.text/a.json', 'x', 10),
]

describe('folders and listing', () => {
  it('lists subfolders with counts and the files directly inside', () => {
    const root = listFolder(repo, 'notes')
    expect(root.folders.map((x) => [x.name, x.files, x.size])).toEqual([['Pathology', 3, 3500], ['Pharma', 0, 0]])
    expect(root.files.map((x) => displayName(x.path))).toEqual(['Welcome'])
    expect(listFolder(repo, 'notes/Pathology').folders.map((x) => x.name)).toEqual(['Renal'])
    expect(noteFiles(repo)).toHaveLength(4)
  })
  it('checks names', () => {
    expect(nameProblem('  ')).toMatch(/type a name/i)
    expect(nameProblem('a/b')).toMatch(/\//)
    expect(nameProblem('.secret')).toMatch(/dot/)
    expect(nameProblem('Cardio: week 1')).toMatch(/special/)
    expect(nameProblem('Cardio week 1')).toBeNull()
  })
  it('finds a free name for an upload', () => {
    expect(freePath(repo, 'notes/Pathology', 'Neoplasia.pdf')).toBe('notes/Pathology/Neoplasia (2).pdf')
    expect(freePath(repo, 'notes', 'new: file.PDF')).toBe('notes/new- file.pdf')
  })
})

describe('plans', () => {
  it('makes a folder with a marker file', () => {
    expect(newFolderPlan(repo, 'notes', 'Micro')).toEqual({ path: 'notes/Micro', changes: [{ path: 'notes/Micro/.keep', content: '' }] })
    expect(newFolderPlan(repo, 'notes', 'pathology')).toEqual({ error: expect.stringMatching(/already/) })
  })
  it('renames a file keeping .pdf and reusing its content', () => {
    const p = renamePlan(repo, 'notes/Welcome.pdf', 'Start here')
    expect(p).toEqual({ path: 'notes/Start here.pdf', changes: [{ path: 'notes/Start here.pdf', sha: 'd' }, { path: 'notes/Welcome.pdf', sha: null }] })
  })
  it('renames a folder by moving everything under it', () => {
    const p = renamePlan(repo, 'notes/Pathology', 'Path') as any
    expect(p.changes.filter((c: any) => c.sha).map((c: any) => c.path)).toEqual(['notes/Path/Neoplasia.pdf', 'notes/Path/Inflammation.pdf', 'notes/Path/Renal/GN.pdf'])
    expect(p.changes.filter((c: any) => c.sha === null)).toHaveLength(3)
    expect(renamePlan(repo, 'notes/Pathology', 'pharma')).toEqual({ error: expect.stringMatching(/already/) })
    expect((renamePlan(repo, 'notes/Pathology', 'pathology') as any).changes.length).toBe(6)
  })
  it('moves, but not into itself or onto a same-named item', () => {
    expect((movePlan(repo, 'notes/Welcome.pdf', 'notes/Pharma') as any).path).toBe('notes/Pharma/Welcome.pdf')
    expect(movePlan(repo, 'notes/Pathology', 'notes/Pathology/Renal')).toEqual({ error: expect.stringMatching(/inside itself/) })
    expect(movePlan([...repo, f('notes/Pharma/Welcome.pdf', 'z')], 'notes/Welcome.pdf', 'notes/Pharma')).toEqual({ error: expect.stringMatching(/already has/) })
  })
  it('deletes, keeping an emptied parent folder', () => {
    expect(deletePlan(repo, 'notes/Pathology/Renal/GN.pdf')).toEqual([{ path: 'notes/Pathology/Renal/GN.pdf', sha: null }, { path: 'notes/Pathology/Renal/.keep', content: '' }])
    expect(deletePlan(repo, 'notes/Pathology')).toHaveLength(3)
  })
  it('applies a committed plan to the local list', () => {
    const p = renamePlan(repo, 'notes/Welcome.pdf', 'Start') as any
    const out = applyChanges(repo, p.changes, new Map([['notes/Start.pdf', 'd']]))
    expect(out.find((x) => x.path === 'notes/Start.pdf')).toEqual({ path: 'notes/Start.pdf', sha: 'd', size: 50 })
    expect(out.some((x) => x.path === 'notes/Welcome.pdf')).toBe(false)
  })
  it('formats sizes', () => {
    expect([formatBytes(500), formatBytes(2048), formatBytes(5.5 * 1024 * 1024), formatBytes(1.5 * 1024 ** 3)]).toEqual(['500 B', '2 KB', '5.5 MB', '1.50 GB'])
  })
})

describe('GitHub commits', () => {
  it('uploads, renames and deletes in single commits, retrying if the branch moved', async () => {
    const fake = fakeGithub({ 'notes/Old.pdf': '%PDF-old' })
    const gh = new GitHub('t', 'o', 'r', fake.fetch)
    const shas = await gh.commitChanges('upload', [{ path: 'notes/New.pdf', content: new Uint8Array([37, 80, 68, 70]) }])
    expect(fake.files.get('notes/New.pdf')!.bytes).toEqual(Buffer.from([37, 80, 68, 70]))
    const oldSha = fake.files.get('notes/Old.pdf')!.sha
    fake.state.refConflicts = 1
    await gh.commitChanges('rename', [{ path: 'notes/Renamed.pdf', sha: oldSha }, { path: 'notes/Old.pdf', sha: null }])
    expect(fake.files.has('notes/Old.pdf')).toBe(false)
    expect(fake.files.get('notes/Renamed.pdf')!.text).toBe('%PDF-old')
    expect(fake.calls.filter((c) => c.path === '<git POST blobs>')).toHaveLength(1)
    expect(fake.state.commits).toBe(2)
    const blob = await gh.getBlob(shas.get('notes/New.pdf')!)
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]))
  })
})

describe('notes sync', () => {
  it('stores the notes list and downloads only folders kept offline', async () => {
    const fake = fakeGithub({ 'notes/Path/A.pdf': '%PDF-a', 'notes/Pharma/B.pdf': '%PDF-b', 'notes/Pharma/.keep': '' })
    const store = await openStore('notes-sync-1')
    await store.setSettings({ token: 't', device: 'ipad' })
    await store.setNotesLocal({ offline: ['notes/Pharma'] })
    await store.putNoteBlob('gone-sha', new Blob(['old']))
    await sync(store, new GitHub('t', 'o', 'r', fake.fetch), new Date())
    expect((await store.getNotesIndex()).map((n) => n.path)).toEqual(['notes/Path/A.pdf', 'notes/Pharma/B.pdf', 'notes/Pharma/.keep'])
    const have = await store.noteBlobShas()
    expect([...have.keys()]).toEqual([fake.files.get('notes/Pharma/B.pdf')!.sha])
  })
  it('pulls saved note text for offline search and drops text whose file is gone', async () => {
    const fake = fakeGithub({ 'notes/A.pdf': '%PDF-a', 'notes/.text/abc.json': '{"v":1,"pages":["alpha page"]}' })
    const store = await openStore('notes-sync-2')
    await store.setSettings({ token: 't', device: 'ipad' })
    await store.setNoteText('old', ['stale'])
    await sync(store, new GitHub('t', 'o', 'r', fake.fetch), new Date())
    expect(await store.getNotesText()).toEqual({ abc: ['alpha page'] })
    expect((await store.getNotesIndex()).some((n) => n.path === 'notes/.text/abc.json')).toBe(true)
  })
})
