import { createPortal } from 'preact/compat'
import { useEffect, useState } from 'preact/hooks'
import { useApp } from './state'

/** An image from the bank, served from this device; tap to view full screen. */
export function MediaImage({ path, alt }: { path: string; alt?: string }) {
  const { store, data } = useApp()
  const [url, setUrl] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [open, setOpen] = useState(false)
  const credit = data?.credits?.get(path)
  const label = alt || credit?.title || 'Clinical image'

  useEffect(() => {
    let alive = true
    let made: string | null = null
    void store.getMedia(path).then((blob) => {
      if (!alive) return
      if (!blob) return setMissing(true)
      made = URL.createObjectURL(blob)
      setUrl(made)
    })
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [path])

  if (missing) return <p class="notice">Image not available offline yet — sync once online.</p>
  return (
    <figure class="media">
      {url ? (
        <button class="media-open" onClick={() => setOpen(true)} aria-label={`Enlarge: ${label}`}>
          <img src={url} alt={label} />
        </button>
      ) : <div class="media-loading" aria-hidden="true" />}
      {credit && (
        <figcaption>
          {credit.sourceUrl
            ? <a href={credit.sourceUrl} target="_blank" rel="noopener">{`${credit.title || 'Image'} — ${credit.author}, ${credit.license}`}</a>
            : `${credit.title || 'Image'} — ${credit.author}, ${credit.license}`}
        </figcaption>
      )}
      {open && url && (
        createPortal(<div class="viewer" role="dialog" aria-label={label} onClick={() => setOpen(false)}>
          <img src={url} alt={label} onClick={(e) => e.stopPropagation()} />
          <button class="viewer-close" onClick={() => setOpen(false)}>Close</button>
        </div>, document.body)
      )}
    </figure>
  )
}
