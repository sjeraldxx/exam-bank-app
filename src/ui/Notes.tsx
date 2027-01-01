import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { NotesLocal } from '../store/db'
import { MAX_FILE_BYTES, SyncError, type Change } from '../sync/github'
import {
  allFolders, applyChanges, baseName, deletePlan, displayName, formatBytes, freePath, isPdf, listFolder, movePlan,
  newFolderPlan, noteFiles, NOTES_ROOT, parentOf, renamePlan, REPO_HIGH, REPO_WARN, type NoteFile,
} from '../notes/model'
import { extractPages, indexNotes, textChange, unindexed } from '../notes/indexer'
import { gitBlobSha, searchNotes, textPath } from '../notes/text'
import { noteMarks, noteTags } from '../notes/marks'
import { SUBJECT_CODES, SUBJECTS } from '../domain/config'
import { Icon } from './Icon'
import { useApp } from './state'

type Panel =
  | { kind: 'newfolder' }
  | { kind: 'rename'; path: string; isFile: boolean }
  | { kind: 'move'; path: string }
  | { kind: 'delete'; path: string; isFile: boolean }
  | { kind: 'menu'; path: string; isFile: boolean }
  | { kind: 'link' }

const folderLabel = (path: string) => (path === NOTES_ROOT ? 'Notes' : baseName(path))

function ago(iso: string | undefined, now: Date): string {
  if (!iso) return ''
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86400000)
  return days <= 0 ? 'Opened today' : days === 1 ? 'Opened yesterday' : days < 30 ? `Opened ${days} days ago` : `Opened ${new Date(iso).toLocaleDateString()}`
}

export function Notes() {
  const { store, github, now, go, notesFolder: folder, setNotesFolder: setFolder, setOpenNote, data, notesSubject, setNotesSubject } = useApp()
  const [index, setIndex] = useState<NoteFile[] | null>(null)
  const [local, setLocal] = useState<NotesLocal>({ lastPage: {}, lastOpened: {}, offline: [] })
  const [have, setHave] = useState<Map<string, number>>(new Map())
  const [panel, setPanel] = useState<Panel | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const [sort, setSort] = useState<'name' | 'recent'>('name')
  const [texts, setTexts] = useState<Record<string, string[]>>({})
  const [query, setQuery] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const online = !!github()

  const load = async () => {
    const [i, l, h, t] = await Promise.all([store.getNotesIndex(), store.getNotesLocal(), store.noteBlobShas(), store.getNotesText()])
    setIndex(i); setLocal(l); setHave(h); setTexts(t)
  }
  // Reload after a sync brings a new file list.
  useEffect(() => { void load() }, [data?.settings.lastFullSync])
  useEffect(() => { if (index && !allFolders(index).includes(folder)) setFolder(NOTES_ROOT) }, [index, folder])

  const entries = index ?? []
  const listing = useMemo(() => listFolder(entries, folder), [entries, folder])
  const files = useMemo(() => {
    const xs = [...listing.files]
    if (sort === 'recent') xs.sort((a, b) => (local.lastOpened[b.sha] ?? '').localeCompare(local.lastOpened[a.sha] ?? '') || a.path.localeCompare(b.path))
    else xs.sort((a, b) => displayName(a.path).localeCompare(displayName(b.path), undefined, { numeric: true }))
    return xs
  }, [listing, sort, local])
  const pdfs = noteFiles(entries)
  const repoBytes = pdfs.reduce((a, x) => a + x.size, 0)
  const deviceBytes = [...have.values()].reduce((a, x) => a + x, 0)
  const crumbs = folder.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'))
  const keptOffline = local.offline.some((f) => folder === f || folder.startsWith(f + '/'))

  /** Runs one commit, then updates the local list from the plan. */
  const commit = async (label: string, message: string, changes: Change[], after?: (shas: Map<string, string>) => Promise<void>) => {
    const gh = github()
    if (!gh) { setMsg({ text: 'Connect GitHub in Settings to change your notes.', bad: true }); return false }
    if (!changes.length) { setPanel(null); return true }
    setBusy(label); setMsg(null)
    try {
      const shas = await gh.commitChanges(message, changes)
      const next = applyChanges(entries, changes, shas)
      await store.setNotesIndex(next)
      if (after) await after(shas)
      await load()
      setPanel(null)
      return true
    } catch (e) {
      const m = e instanceof SyncError && e.kind === 'network' ? "You're offline. Changes to notes need an internet connection." : (e as Error).message
      setMsg({ text: m, bad: true })
      return false
    } finally {
      setBusy(null)
    }
  }

  const upload = async (list: FileList | File[] | null) => {
    const picked = [...(list ?? [])]
    if (!picked.length) return
    const tooBig = picked.filter((f) => f.size > MAX_FILE_BYTES)
    const notPdf = picked.filter((f) => !isPdf(f.name) && f.type !== 'application/pdf')
    const ok = picked.filter((f) => !tooBig.includes(f) && !notPdf.includes(f))
    const skipped = [
      ...tooBig.map((f) => `${f.name} is over GitHub's 100 MB limit`),
      ...notPdf.map((f) => `${f.name} isn't a PDF`),
    ]
    let work = entries
    const changes: Change[] = []
    const blobs = new Map<string, Uint8Array>()
    const found = new Map<string, string[]>()
    let scanned = 0
    for (const [i, f] of ok.entries()) {
      setBusy(`Reading ${i + 1} of ${ok.length} for search…`)
      const path = freePath(work, folder, f.name.toLowerCase().endsWith('.pdf') ? f.name : `${f.name}.pdf`)
      const bytes = new Uint8Array(await f.arrayBuffer())
      changes.push({ path, content: bytes })
      blobs.set(path, bytes)
      work = [...work, { path, sha: `pending-${path}`, size: f.size }]
      // Save the page text next to the PDF in the same commit, named by the PDF's git sha.
      const pages = await extractPages(bytes.slice().buffer)
      if (pages) {
        const sha = await gitBlobSha(bytes)
        if (!texts[sha]) changes.push(textChange(sha, pages))
        found.set(sha, pages)
        if (pages.join('').trim().length < 20) scanned++
      }
    }
    setBusy(null)
    const done = await commit(`Uploading ${ok.length} file${ok.length === 1 ? '' : 's'}…`, `notes: upload ${ok.length} file(s) to ${folderLabel(folder)}`, changes, async (shas) => {
      for (const [path, b] of blobs) { const sha = shas.get(path); if (sha) await store.putNoteBlob(sha, await new Response(b as BodyInit).blob()) }
      for (const [sha, pages] of found) await store.setNoteText(sha, pages)
    })
    if (scanned) skipped.push(`${scanned} file${scanned === 1 ? ' looks' : 's look'} scanned (no text), so search can't find words in ${scanned === 1 ? 'it' : 'them'}`)
    if (fileInput.current) fileInput.current.value = ''
    if (done && ok.length) setMsg({ text: `Uploaded ${ok.length} file${ok.length === 1 ? '' : 's'}.${skipped.length ? ` Skipped: ${skipped.join('; ')}.` : ''}`, bad: skipped.length > 0 })
    else if (!ok.length && skipped.length) setMsg({ text: `Skipped: ${skipped.join('; ')}.`, bad: true })
  }

  const submitName = async () => {
    if (!panel) return
    if (panel.kind === 'newfolder') {
      const p = newFolderPlan(entries, folder, name)
      if ('error' in p) return setMsg({ text: p.error, bad: true })
      await commit('Creating folder…', `notes: new folder ${name.trim()}`, p.changes)
    } else if (panel.kind === 'rename') {
      const p = renamePlan(entries, panel.path, name)
      if ('error' in p) return setMsg({ text: p.error, bad: true })
      await commit('Renaming…', `notes: rename ${baseName(panel.path)} to ${baseName(p.path)}`, p.changes)
    }
  }

  /** Google Drive share links point at a viewer page; ask for the file itself instead. */
  const directUrl = (u: string) => {
    const m = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/.exec(u)
    return m ? `https://drive.google.com/uc?export=download&id=${m[1]}` : u
  }
  const fromLink = async () => {
    const url = name.trim()
    if (!/^https?:\/\//i.test(url)) return setMsg({ text: 'Paste a full link starting with https://', bad: true })
    setBusy('Downloading from the link…'); setMsg(null)
    let blob: Blob
    try {
      const res = await fetch(directUrl(url))
      if (!res.ok) throw new Error(String(res.status))
      blob = await res.blob()
    } catch {
      setBusy(null)
      return setMsg({ text: "That site doesn't let apps download its files directly. Open the link in Safari, save the PDF to Files, then use Upload PDFs.", bad: true })
    }
    setBusy(null)
    const head = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()))
    if (head !== '%PDF-') return setMsg({ text: "The link didn't lead to a PDF file (it may be a web page or need a sign-in). Save the PDF to Files, then use Upload PDFs.", bad: true })
    const fname = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || 'Downloaded') || 'Downloaded'
    setPanel(null)
    await upload([new File([await blob.arrayBuffer()], /\.pdf$/i.test(fname) ? fname : `${fname}.pdf`, { type: 'application/pdf' })])
  }

  const moveTo = async (to: string) => {
    if (panel?.kind !== 'move') return
    const p = movePlan(entries, panel.path, to)
    if ('error' in p) return setMsg({ text: p.error, bad: true })
    await commit('Moving…', `notes: move ${baseName(panel.path)} to ${folderLabel(to)}`, p.changes)
  }

  const remove = async () => {
    if (panel?.kind !== 'delete') return
    const changes = deletePlan(entries, panel.path)
    const removed = new Set(changes.filter((c) => 'sha' in c && c.sha === null).map((c) => c.path))
    const goneShas = new Set(entries.filter((e) => removed.has(e.path) && isPdf(e.path)).map((e) => e.sha))
    for (const e of entries) if (!removed.has(e.path) && isPdf(e.path)) goneShas.delete(e.sha) // another copy still uses it
    for (const sha of goneShas) if (entries.some((e) => e.path === textPath(sha))) changes.push({ path: textPath(sha), sha: null })
    await commit('Deleting…', `notes: delete ${baseName(panel.path)}`, changes, async () => { for (const sha of goneShas) await store.setNoteText(sha, null) })
  }

  const toggleOffline = async () => {
    const offline = keptOffline ? local.offline.filter((f) => !(folder === f || folder.startsWith(f + '/') || f.startsWith(folder + '/'))) : [...local.offline.filter((f) => !f.startsWith(folder + '/')), folder]
    await store.setNotesLocal({ offline })
    await load()
    if (!keptOffline) {
      setMsg({ text: `${folderLabel(folder)} will be kept on this device. Downloading now…` })
      const gh = github()
      if (gh) {
        const need = pdfs.filter((f) => f.path.startsWith(folder + '/') && !have.has(f.sha))
        try {
          for (const [i, f] of need.entries()) { setBusy(`Downloading ${i + 1} of ${need.length}…`); await store.putNoteBlob(f.sha, await gh.getBlob(f.sha)) }
          setMsg({ text: `${folderLabel(folder)} is available offline.` })
        } catch { setMsg({ text: 'Some files could not download. They will retry on the next sync.', bad: true }) }
        finally { setBusy(null); await load() }
      }
    }
  }

  const removeDownload = async (sha: string) => {
    await store.deleteNoteBlob(sha)
    setPanel(null)
    await load()
  }

  const open = (f: NoteFile, page?: number) => { setOpenNote({ path: f.path, sha: f.sha, page, query: page ? query : undefined }); go('note') }
  const missing = useMemo(() => unindexed(entries, texts), [entries, texts])
  const tags = useMemo(() => noteTags(data?.events ?? []), [data?.events])
  const markCount = useMemo(() => noteMarks(data?.events ?? []), [data?.events])
  const tagged = SUBJECT_CODES.map((c) => ({ c, files: pdfs.filter((f) => tags.get(f.sha) === c) })).filter((x) => x.files.length)
  const subjectFiles = notesSubject ? pdfs.filter((f) => tags.get(f.sha) === notesSubject) : null
  const fileMeta = (f: NoteFile) => {
    const t = tags.get(f.sha)
    const m = markCount.get(f.sha)?.length ?? 0
    return `${formatBytes(f.size)}${t ? ` · ${SUBJECTS[t].name}` : ''}${m ? ` · ${m} mark${m === 1 ? '' : 's'}` : ''}${have.has(f.sha) ? ' · on this device' : ''}${local.lastOpened[f.sha] ? ` · ${ago(local.lastOpened[f.sha], now())}` : ''}${local.lastPage[f.sha] ? `, page ${local.lastPage[f.sha]}` : ''}`
  }
  const results = useMemo(() => (query.trim() ? searchNotes(pdfs, texts, query) : null), [query, entries, texts])
  const makeSearchable = async () => {
    const gh = github()
    if (!gh) return
    setMsg(null)
    try {
      const n = await indexNotes(store, gh, missing, (d, t) => setBusy(`Making notes searchable: ${Math.min(d + 1, t)} of ${t}…`))
      setMsg({ text: `${n} note${n === 1 ? '' : 's'} can now be searched.` })
    } catch (e) {
      setMsg({ text: e instanceof SyncError && e.kind === 'network' ? "You're offline. Try again when connected." : (e as Error).message, bad: true })
    } finally {
      setBusy(null)
      await load()
    }
  }
  const startPanel = (p: Panel, initial = '') => { setPanel(p); setName(initial); setMsg(null) }

  const sheetTarget = panel && 'path' in panel ? panel.path : null

  return (
    <section class="notes">
      <h2>Notes</h2>
      {!online && <p class="notice">Connect GitHub in Settings to upload and sync notes. Notes already downloaded still open here.</p>}
      {index && pdfs.length > 0 && (
        <p class={repoBytes >= REPO_HIGH ? 'notes-meter high' : repoBytes >= REPO_WARN ? 'notes-meter warn' : 'notes-meter'}>
          {pdfs.length} PDF{pdfs.length === 1 ? '' : 's'} · {formatBytes(repoBytes)} in GitHub · {formatBytes(deviceBytes)} on this device
          {repoBytes >= REPO_HIGH ? '. Your data repo is getting large; GitHub slows down past a few GB, so consider deleting old handouts.' : repoBytes >= REPO_WARN ? '. Past 1 GB, syncing slows down a little.' : ''}
        </p>
      )}

      {pdfs.length > 0 && (
        <div class="search notes-search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search all notes" aria-label="Search all notes" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          {query && <button class="iconbtn" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="close" size={18} /></button>}
        </div>
      )}
      {missing.length > 0 && online && !query && (
        <p class="notes-index">
          {missing.length} note{missing.length === 1 ? " isn't" : "s aren't"} searchable yet.{' '}
          <button class="linkbtn" disabled={!!busy} onClick={() => void makeSearchable()}>Make {missing.length === 1 ? 'it' : 'them'} searchable</button>
        </p>
      )}
      {tagged.length > 0 && !query && (
        <div class="chips subject-chips" role="group" aria-label="Notes by subject">
          <button class={!notesSubject ? 'chip on' : 'chip'} aria-pressed={!notesSubject} onClick={() => setNotesSubject(null)}>Folders</button>
          {tagged.map(({ c, files: fs }) => (
            <button key={c} class={notesSubject === c ? 'chip on' : 'chip'} aria-pressed={notesSubject === c} onClick={() => setNotesSubject(notesSubject === c ? null : c)}>{SUBJECTS[c].name} ({fs.length})</button>
          ))}
        </div>
      )}
      {subjectFiles && !query ? (
        <section aria-label={`${SUBJECTS[notesSubject!].name} notes`}>
          {subjectFiles.length === 0 ? <p class="muted">No notes are tagged {SUBJECTS[notesSubject!].name} yet. Open a note and tag it in Study tools.</p> : (
            <ul class="notes-list">
              {subjectFiles.map((f) => (
                <li key={f.path}>
                  <button class="nl-main" onClick={() => open(f)} aria-label={`Open ${displayName(f.path)}`}>
                    <Icon name="file" />
                    <span class="nl-text"><strong>{displayName(f.path)}</strong><small>{parentOf(f.path) === NOTES_ROOT ? 'Notes' : parentOf(f.path).slice(NOTES_ROOT.length + 1)} · {fileMeta(f)}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : results ? (
        <section aria-label="Search results" class="notes-results">
          {busy && <p class="notice" role="status">{busy}</p>}
          <p class="muted">{results.length ? `Found in ${results.length} note${results.length === 1 ? '' : 's'}.` : 'No matches.'}{missing.length ? ` ${missing.length} note${missing.length === 1 ? ' is' : 's are'} not searchable yet.` : ''}</p>
          <ul class="result-list">
            {results.map((r) => (
              <li key={r.file.path}>
                <button class="result-title" onClick={() => open(r.file, r.pages[0]?.page)}>
                  <Icon name="file" size={18} /><strong>{displayName(r.file.path)}</strong>
                  <small>{parentOf(r.file.path) === NOTES_ROOT ? 'Notes' : parentOf(r.file.path).slice(NOTES_ROOT.length + 1)}</small>
                </button>
                {r.pages.map((h) => (
                  <button key={h.page} class="result-hit" onClick={() => open(r.file, h.page)} aria-label={`${displayName(r.file.path)}, page ${h.page}`}>
                    <span class="rh-page">p. {h.page}</span>
                    <span class="rh-text">{h.snippet.before}<mark>{h.snippet.match}</mark>{h.snippet.after}</span>
                  </button>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ) : <>
      {folder !== NOTES_ROOT && <nav class="crumbs" aria-label="Folder path">
        {crumbs.map((c, i) => (
          <span key={c}>
            {i > 0 && <span class="crumb-sep" aria-hidden="true">/</span>}
            {i === crumbs.length - 1 ? <strong aria-current="page">{folderLabel(c)}</strong> : <button class="linkbtn" onClick={() => { setFolder(c); setPanel(null) }}>{folderLabel(c)}</button>}
          </span>
        ))}
      </nav>}

      <div class="notes-bar">
        <button class="btn primary small" disabled={!online || !!busy} onClick={() => fileInput.current?.click()}><Icon name="upload" size={18} />Upload PDFs</button>
        <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden aria-label="Choose PDF files" onChange={(e) => void upload((e.target as HTMLInputElement).files)} />
        <button class="btn ghost small" disabled={!online || !!busy} onClick={() => startPanel({ kind: 'newfolder' })}><Icon name="folder" size={18} />New folder</button>
        <button class="btn ghost small" disabled={!online || !!busy} onClick={() => startPanel({ kind: 'link' })}><Icon name="download" size={18} />From a link</button>
        <button class={keptOffline ? 'chip on' : 'chip'} aria-pressed={keptOffline} disabled={!!busy} onClick={() => void toggleOffline()}><Icon name="download" size={16} />Keep offline</button>
        <span class="spacer" />
        <div class="seg mini" role="group" aria-label="Sort">
          <button class={sort === 'name' ? 'chip on' : 'chip'} aria-pressed={sort === 'name'} onClick={() => setSort('name')}>Name</button>
          <button class={sort === 'recent' ? 'chip on' : 'chip'} aria-pressed={sort === 'recent'} onClick={() => setSort('recent')}>Recent</button>
        </div>
      </div>

      {busy && <p class="notice" role="status">{busy}</p>}
      {msg && <p class={msg.bad ? 'notice bad' : 'notice'} role="status">{msg.text}</p>}

      {panel && (panel.kind === 'newfolder' || panel.kind === 'rename') && (
        <form class="card notes-panel" onSubmit={(e) => { e.preventDefault(); void submitName() }}>
          <label class="field">
            {panel.kind === 'newfolder' ? `New folder in ${folderLabel(folder)}` : `Rename ${panel.isFile ? displayName(panel.path) : baseName(panel.path)}`}
            <input type="text" value={name} autoFocus onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <div class="row">
            <button type="submit" class="btn primary small" disabled={!!busy}>{panel.kind === 'newfolder' ? 'Create' : 'Rename'}</button>
            <button type="button" class="btn ghost small" onClick={() => setPanel(null)}>Cancel</button>
          </div>
        </form>
      )}

      {panel?.kind === 'link' && (
        <form class="card notes-panel" onSubmit={(e) => { e.preventDefault(); void fromLink() }}>
          <label class="field">
            Link to a PDF (saved into {folderLabel(folder)})
            <input type="url" inputMode="url" placeholder="https://…" value={name} autoFocus onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <p class="muted small-note">Works when the site allows downloads by apps. Google Drive links work only for files shared with "Anyone with the link".</p>
          <div class="row">
            <button type="submit" class="btn primary small" disabled={!!busy}>Add</button>
            <button type="button" class="btn ghost small" onClick={() => setPanel(null)}>Cancel</button>
          </div>
        </form>
      )}
      {panel?.kind === 'move' && (
        <div class="card notes-panel">
          <p><strong>Move {displayName(panel.path)} to…</strong></p>
          <ul class="move-list">
            {allFolders(entries).filter((f) => f !== parentOf(panel.path) && f !== panel.path && !f.startsWith(panel.path + '/')).map((f) => (
              <li key={f}><button class="linkbtn" disabled={!!busy} onClick={() => void moveTo(f)} style={{ paddingLeft: `${(f.split('/').length - 1) * 14}px` }}><Icon name="folder" size={16} />{folderLabel(f)}</button></li>
            ))}
          </ul>
          <button class="btn ghost small" onClick={() => setPanel(null)}>Cancel</button>
        </div>
      )}

      {panel?.kind === 'delete' && (() => {
        const inside = panel.isFile ? 0 : pdfs.filter((f) => f.path.startsWith(panel.path + '/')).length
        return (
          <div class="card notes-panel danger">
            <p><strong>Delete {panel.isFile ? displayName(panel.path) : `the folder ${baseName(panel.path)}`}{inside ? ` and the ${inside} file${inside === 1 ? '' : 's'} in it` : ''}?</strong></p>
            <p class="muted">It's removed from your data repo on every device. GitHub keeps the old version in the repo's history, so it can still be recovered there.</p>
            <div class="row">
              <button class="btn danger small" disabled={!!busy} onClick={() => void remove()}>Delete</button>
              <button class="btn ghost small" onClick={() => setPanel(null)}>Cancel</button>
            </div>
          </div>
        )
      })()}

      {index === null ? <p class="muted">Loading…</p> : listing.folders.length + files.length === 0 ? (
        <div class="empty card">
          <Icon name="folder" />
          <p>{folder === NOTES_ROOT ? 'No notes yet. Upload your PDF handouts and trans, and make folders for each subject.' : 'This folder is empty.'}</p>
        </div>
      ) : (
        <ul class="notes-list">
          {listing.folders.map((f) => (
            <li key={f.path} class={sheetTarget === f.path ? 'sel' : ''}>
              <button class="nl-main" onClick={() => { setFolder(f.path); setPanel(null) }} aria-label={`Open folder ${f.name}`}>
                <Icon name="folder" />
                <span class="nl-text"><strong>{f.name}</strong><small>{f.files} file{f.files === 1 ? '' : 's'}{f.size ? ` · ${formatBytes(f.size)}` : ''}</small></span>
              </button>
              <button class="iconbtn" aria-label={`More actions for ${f.name}`} onClick={() => startPanel({ kind: 'menu', path: f.path, isFile: false })}><Icon name="more" /></button>
              {panel?.kind === 'menu' && panel.path === f.path && <ActionSheet isFile={false} onRename={() => startPanel({ kind: 'rename', path: f.path, isFile: false }, f.name)} onMove={() => startPanel({ kind: 'move', path: f.path })} onDelete={() => startPanel({ kind: 'delete', path: f.path, isFile: false })} onClose={() => setPanel(null)} disabled={!online} />}
            </li>
          ))}
          {files.map((f) => (
            <li key={f.path} class={sheetTarget === f.path ? 'sel' : ''}>
              <button class="nl-main" onClick={() => open(f)} aria-label={`Open ${displayName(f.path)}`}>
                <Icon name="file" />
                <span class="nl-text">
                  <strong>{displayName(f.path)}</strong>
                  <small>{fileMeta(f)}</small>
                </span>
              </button>
              <button class="iconbtn" aria-label={`More actions for ${displayName(f.path)}`} onClick={() => startPanel({ kind: 'menu', path: f.path, isFile: true })}><Icon name="more" /></button>
              {panel?.kind === 'menu' && panel.path === f.path && (
                <ActionSheet isFile onRename={() => startPanel({ kind: 'rename', path: f.path, isFile: true }, displayName(f.path))} onMove={() => startPanel({ kind: 'move', path: f.path })} onDelete={() => startPanel({ kind: 'delete', path: f.path, isFile: true })} onClose={() => setPanel(null)} disabled={!online}
                  onRemoveDownload={have.has(f.sha) ? () => void removeDownload(f.sha) : undefined} />
              )}
            </li>
          ))}
        </ul>
      )}
      </>}
    </section>
  )
}

function ActionSheet(p: { isFile: boolean; onRename: () => void; onMove: () => void; onDelete: () => void; onClose: () => void; onRemoveDownload?: () => void; disabled: boolean }) {
  return (
    <div class="action-sheet" role="menu">
      <button role="menuitem" disabled={p.disabled} onClick={p.onRename}>Rename</button>
      <button role="menuitem" disabled={p.disabled} onClick={p.onMove}>Move</button>
      {p.onRemoveDownload && <button role="menuitem" onClick={p.onRemoveDownload}>Remove download</button>}
      <button role="menuitem" class="danger-text" disabled={p.disabled} onClick={p.onDelete}>Delete</button>
      <button role="menuitem" onClick={p.onClose}>Cancel</button>
    </div>
  )
}
