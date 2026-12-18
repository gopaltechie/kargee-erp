import { useCallback, useEffect, useState } from 'react'

const KEY = 'kargee.sidebar'

/** Desktop: expanded or minified (remembered). Mobile and tablet: an off-canvas drawer. */
export function useSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) === 'collapsed'
    } catch {
      return false
    }
  })
  const [drawerOpen, setDrawerOpen] = useState(false)

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current
      try {
        window.localStorage.setItem(KEY, next ? 'collapsed' : 'expanded')
      } catch {
        // Not remembered when storage is unavailable.
      }
      return next
    })
  }, [])

  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  return { collapsed, toggleCollapsed, drawerOpen, openDrawer: () => setDrawerOpen(true), closeDrawer }
}
