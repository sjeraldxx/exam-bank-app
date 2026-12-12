import { useEffect } from 'preact/hooks'
import type { Cheer } from '../personal/cheers'
import { Icon } from './Icon'

export function Toast({ cheer, onClose, ms = 4500 }: { cheer: Cheer; onClose: () => void; ms?: number }) {
  useEffect(() => { const t = setTimeout(onClose, ms); return () => clearTimeout(t) }, [cheer])
  return (
    <div class={`toast ${cheer.tone}`} role="status">
      <Icon name={cheer.tone === 'milestone' ? 'flame' : 'sparkle'} />
      <p><strong>{cheer.title}</strong>{cheer.body}</p>
      <button aria-label="Dismiss" onClick={onClose}><Icon name="close" size={18} /></button>
    </div>
  )
}
