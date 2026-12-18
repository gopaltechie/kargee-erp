import { useCallback, useState } from 'react'

const KEY = 'kargee.sidebar'

/** Whether the docked sidebar is expanded (true) or minified to an icon rail (false), remembered in localStorage. */
export function usePersistedSidebar(): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) !== 'collapsed'
    } catch {
      return true
    }
  })
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next)
    try {
      window.localStorage.setItem(KEY, next ? 'expanded' : 'collapsed')
    } catch {
      // Not remembered when storage is unavailable.
    }
  }, [])
  return [open, setOpen]
}
