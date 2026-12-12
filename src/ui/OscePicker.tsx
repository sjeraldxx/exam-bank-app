import { useState } from 'preact/hooks'
import { WARDS, type Ward } from '../domain/types'
import { latestByStation, redoList } from '../stats/osce'
import { COMMON_LABEL, TYPE_LABEL, WARD_LABEL } from './osceLabels'
import { useApp } from './state'
import { Icon } from './Icon'

export function OscePicker() {
  const { data, go, setOpenStation, activeStation, now, rand } = useApp()
  const d = data!
  const [ward, setWard] = useState<Ward | 'all'>('all')
  const latest = latestByStation(d.events)
  const redo = new Set(redoList(d.stations, d.events, now()).map((s) => s.id))
  const list = d.stations.filter((s) => ward === 'all' || s.ward === ward).sort((a, b) => a.ward.localeCompare(b.ward) || a.title.localeCompare(b.title))
  const open = (id: string) => { setOpenStation(id); go('osce-station') }

  return (
    <section class="osce-picker">
      <div class="pagehead">
        <button class="iconbtn" aria-label="Back" onClick={() => go('home')}><Icon name="back" /></button>
        <h2>OSCE stations</h2>
      </div>
      {activeStation && (
        <div class="resume">
          <p>Station in progress: {d.stations.find((s) => s.id === activeStation.stationId)?.title}</p>
          <button class="primary" onClick={() => open(activeStation.stationId)}>Resume station</button>
        </div>
      )}
      {!d.stations.length ? (
        <p class="notice">No OSCE stations yet — they arrive when you sync.</p>
      ) : (
        <>
          <fieldset class="seg ward-chips">
            <legend class="sr">Ward</legend>
            {(['all', ...WARDS] as const).map((w) => (
              <label key={w} class={ward === w ? 'on' : ''}>
                <input type="radio" name="ward" checked={ward === w} onChange={() => setWard(w)} aria-label={w === 'all' ? 'All wards' : WARD_LABEL[w]} />
                {w === 'all' ? 'All wards' : WARD_LABEL[w]}
              </label>
            ))}
          </fieldset>
          <div class="row" style={{ marginTop: 0 }}>
            <button class="btn ghost" disabled={!list.length} onClick={() => open(list[Math.floor(rand() * list.length)].id)}><Icon name="sparkle" size={18} />Random station</button>
          </div>
          {!list.length && <p class="muted">No stations for this ward yet.</p>}
          <ul class="stations grid">
            {list.map((s) => {
              const last = latest.get(s.id)
              return (
                <li key={s.id}>
                  <div>
                    <strong>{s.title}</strong>
                    <span class="muted">{WARD_LABEL[s.ward]}, {TYPE_LABEL[s.type].toLowerCase()}, {COMMON_LABEL[s.commonness].toLowerCase()}, {s.minutes} min</span>
                    {last && <span class={redo.has(s.id) ? 'last redo' : 'last'}>Last: {Math.round(last.score * 100)}%{last.criticalMissed.length ? `, ${last.criticalMissed.length} critical missed` : ''}{redo.has(s.id) ? ' — due for a redo' : ''}</span>}
                  </div>
                  <button class="btn primary small" onClick={() => open(s.id)} aria-label={`Open ${s.title}`}>Open</button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
