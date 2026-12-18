import { useSyncExternalStore } from 'react'

/** Below this width the sidebar is an off-canvas drawer (phones and tablets); at or above it is a docked sidebar. */
const DRAWER_BELOW = 1024
const QUERY = `(max-width: ${DRAWER_BELOW - 1}px)`

function subscribe(onChange: () => void): () => void {
  const list = window.matchMedia(QUERY)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  )
}
