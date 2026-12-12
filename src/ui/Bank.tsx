import { useMemo, useState } from 'preact/hooks'
import { SUBJECTS, SUBJECT_CODES } from '../domain/config'
import type { SubjectCode } from '../domain/types'
import { Icon } from './Icon'
import { Import } from './Import'
import { QuestionView } from './QuestionView'
import { useApp } from './state'
import { useWide } from './useMedia'

const PAGE = 50

export function Bank() {
  const { data, route } = useApp()
  const d = data!
  const [view, setView] = useState<'browse' | 'add'>(route === 'import' || !d.bank.length ? 'add' : 'browse')
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState<SubjectCode | null>(null)
  const [shown, setShown] = useState(PAGE)
  const [openId, setOpenId] = useState<string | null>(null)

  const images = d.bank.filter((q) => q.type === 'image_mcq' || q.media.length > 0).length
  const caseSets = new Set(d.bank.map((q) => q.case).filter(Boolean)).size
  const unchecked = d.bank.filter((q) => !q.verified).length
  const present = SUBJECT_CODES.filter((c) => d.bank.some((q) => q.subject === c))
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return d.bank.filter((q) => (!subject || q.subject === subject) && (!needle || (q.stem + ' ' + q.topic).toLowerCase().includes(needle)))
  }, [d.bank, query, subject])

  const wide = useWide()
  const open = openId ? d.bank.find((q) => q.id === openId) : undefined
  if (open && !wide) return <QuestionView q={open} onBack={() => setOpenId(null)} />

  const browse = (
    <>
          <label class="search">
            <Icon name="search" size={18} />
            <input type="search" aria-label="Search questions" placeholder="Search stems and topics" value={query} onInput={(e) => { setQuery((e.target as HTMLInputElement).value); setShown(PAGE) }} />
          </label>
          <div class="chips filter-chips" role="group" aria-label="Subject">
            <button class={!subject ? 'chip on' : 'chip'} onClick={() => setSubject(null)}>All</button>
            {present.map((c) => <button key={c} class={subject === c ? 'chip on' : 'chip'} onClick={() => setSubject(c)}>{SUBJECTS[c].name}</button>)}
          </div>
          <p class="muted small-print">{list.length} shown</p>
          <ul class="qlist">
            {list.slice(0, shown).map((q) => (
              <li key={q.id} aria-label={`Question: ${q.topic}`}>
                <button aria-label={`Open question: ${q.stem.slice(0, 60)}`} onClick={() => setOpenId(q.id)}>
                  <span class="qlist-top"><strong>{q.topic}</strong>
                    {q.media.length > 0 && <span class="badge img">Image</span>}
                    {q.case && <span class="badge is-case">Case</span>}
                    {!q.verified && <span class="badge">Unchecked</span>}
                  </span>
                  <span class="qlist-stem">{q.stem.length > 90 ? q.stem.slice(0, 90) + '…' : q.stem}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.length > shown && <button class="btn ghost block" onClick={() => setShown(shown + PAGE)}>Show more</button>}
          {!list.length && <p class="muted">No questions match.</p>}
    </>
  )

  return (
    <section class="bank">
      <h2>Your bank</h2>
      <div class="bank-stats card">
        <div><b>{d.bank.length} questions</b><span>{images} with images · {caseSets} case sets</span></div>
        <div><b>{d.stations.length}</b><span>OSCE stations</span></div>
        <div><b>{unchecked}</b><span>unchecked</span></div>
      </div>
      {d.settings.lastSync && <p class="muted small-print"><Icon name="sync" size={14} /> Last synced {new Date(d.settings.lastSync).toLocaleString()}</p>}

      <fieldset class="seg wide">
        <legend class="sr">Bank view</legend>
        <div class="seg-track">
          {([['browse', 'Browse'], ['add', 'Add questions']] as const).map(([k, l]) => (
            <label key={k} class={view === k ? 'on' : ''}>
              <input type="radio" name="bankview" checked={view === k} onChange={() => setView(k)} aria-label={l} />{l}
            </label>
          ))}
        </div>
      </fieldset>

      {view === 'add' ? <Import /> : wide ? (
        <div class="bank-split">
          <div class="bank-list">{browse}</div>
          <div class="bank-detail">
            {open ? <QuestionView key={open.id} q={open} onBack={() => setOpenId(null)} /> : <p class="muted pick">Pick a question to see it here.</p>}
          </div>
        </div>
      ) : browse}
    </section>
  )
}
