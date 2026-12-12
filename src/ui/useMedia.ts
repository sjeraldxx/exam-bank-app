import { useEffect, useState } from 'preact/hooks'

export const WIDE_QUERY = '(min-width: 900px)'
/** Side navigation rail: wide screens, or phones held sideways. Keep in sync with styles.css. */
export const RAIL_QUERY = '(min-width: 900px), (orientation: landscape) and (max-height: 520px) and (min-width: 560px)'

/** Live result of a CSS media query; false where matchMedia doesn't exist. */
export function useMedia(query: string): boolean {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  const [matches, setMatches] = useState(get)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const on = (e: { matches: boolean }) => setMatches(e.matches)
    setMatches(mql.matches)
    mql.addEventListener?.('change', on)
    return () => mql.removeEventListener?.('change', on)
  }, [query])
  return matches
}

export const useWide = () => useMedia(WIDE_QUERY)
