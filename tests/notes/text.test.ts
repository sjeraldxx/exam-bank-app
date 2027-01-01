import { describe, expect, it } from 'vitest'
import { findInPages, fold, gitBlobSha, hasText, parseText, searchNotes, serializeText, shaFromTextPath, snippet, terms, textPath } from '../../src/notes/text'
import { unindexed } from '../../src/notes/indexer'

describe('note text search', () => {
  it('matches git blob shas', async () => {
    // `printf 'hello\n' | git hash-object --stdin`
    expect(await gitBlobSha(new TextEncoder().encode('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a')
  })
  it('round-trips the saved text and its path', () => {
    expect(parseText(serializeText(['a', 'b']))).toEqual(['a', 'b'])
    expect(parseText('{bad')).toBeNull()
    expect(shaFromTextPath(textPath('abc'))).toBe('abc')
  })
  it('splits terms, keeps quoted phrases and ignores accents and case', () => {
    expect(terms('IgA "red cell casts" x')).toEqual(['iga', 'red cell casts'])
    expect(fold('Pólipo')).toBe('polipo')
  })
  it('finds pages with every term and counts hits', () => {
    const pages = ['Nephritic: red cell casts, low C3.', 'Nephrotic: proteinuria. Casts are fatty.', 'IgA nephropathy after URI. IgA deposits.']
    expect(findInPages(pages, 'casts')).toEqual([{ page: 1, hits: 1 }, { page: 2, hits: 1 }])
    expect(findInPages(pages, 'iga')).toEqual([{ page: 3, hits: 2 }])
    expect(findInPages(pages, 'iga casts')).toEqual([])
  })
  it('builds a snippet around the first match', () => {
    const s = snippet('x'.repeat(200) + ' Kimmelstiel-Wilson nodules ' + 'y'.repeat(200), 'kimmelstiel', 20)
    expect(s.match).toBe('Kimmelstiel')
    expect(s.before.startsWith('…')).toBe(true)
    expect(s.after.endsWith('…')).toBe(true)
  })
  it('searches all notes, counting name matches, best first', () => {
    const files = [{ path: 'notes/Renal.pdf', sha: 'r', size: 1 }, { path: 'notes/Cardio.pdf', sha: 'c', size: 1 }, { path: 'notes/Old IgA.pdf', sha: 'o', size: 1 }]
    const texts = { r: ['IgA nephropathy. IgA IgA.', 'nothing'], c: ['IgA? no'] }
    const out = searchNotes(files, texts, 'IgA')
    expect(out.map((x) => [x.file.sha, x.total])).toEqual([['o', 5], ['r', 3], ['c', 1]])
    expect(out[1].pages[0].page).toBe(1)
    expect(unindexed(files, texts).map((f) => f.sha)).toEqual(['o'])
  })
  it('spots scanned PDFs with no text', () => {
    expect(hasText(['', ' ', ''])).toBe(false)
    expect(hasText(['A long enough page of real extracted handout text here.'])).toBe(true)
  })
})
