import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { LogOut, Menu, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { useAuth } from '../auth/auth-context'
import { useTheme } from '../theme/theme-context'
import { BRAND_ICON, NAV } from './nav'
import { useSidebar } from './useSidebar'

/** The one shell around every signed-in page: sidebar, top bar and content. Pages never build their own. */
export function AppLayout() {
  const { user, ability, signOut } = useAuth()
  const { choice, setChoice } = useTheme()
  const sidebar = useSidebar()
  const location = useLocation()
  const { closeDrawer } = sidebar

  useEffect(() => {
    closeDrawer()
  }, [location.pathname, closeDrawer])

  const nextTheme = choice === 'system' ? 'light' : choice === 'light' ? 'dark' : 'system'
  const ThemeIcon = choice === 'dark' ? Moon : choice === 'light' ? Sun : Monitor
  const Brand = BRAND_ICON

  return (
    <div className="app" data-collapsed={sidebar.collapsed}>
      <header className="topbar">
        <button type="button" className="icon-btn menu-button-mobile" aria-label="Open menu" aria-expanded={sidebar.drawerOpen} aria-controls="sidebar" onClick={sidebar.openDrawer}>
          <Menu size={20} aria-hidden="true" />
        </button>
        <Link to="/" className="brand" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: 'inherit', textDecoration: 'none' }}>
          <Brand size={22} aria-hidden="true" /> Kargee ERP
        </Link>
        <span className="spacer" />
        <button
          type="button"
          className="icon-btn sidebar-toggle"
          onClick={sidebar.toggleCollapsed}
          aria-label={sidebar.collapsed ? 'Expand sidebar' : 'Minify sidebar'}
          aria-expanded={!sidebar.collapsed}
          aria-controls="sidebar"
        >
          {sidebar.collapsed ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="icon-btn" onClick={() => setChoice(nextTheme)} aria-label={`Theme: ${choice}. Switch to ${nextTheme}`} title={`Theme: ${choice}`}>
          <ThemeIcon size={20} aria-hidden="true" />
        </button>
        <span className="who">{user?.name}</span>
        <button type="button" className="icon-btn" onClick={() => void signOut()} aria-label="Sign out" title="Sign out">
          <LogOut size={20} aria-hidden="true" />
        </button>
      </header>

      {sidebar.drawerOpen ? <div className="backdrop" onClick={sidebar.closeDrawer} aria-hidden="true" /> : null}
      <nav id="sidebar" className="sidebar" data-open={sidebar.drawerOpen} aria-label="Main">
        {NAV.map((group) => {
          const items = group.items.filter((item) => ability.can(...item.can))
          if (items.length === 0) return null
          return (
            <div key={group.title || 'top'}>
              {group.title ? <div className="nav-group">{group.title}</div> : null}
              {items.map((item) => (
                <NavLink key={item.path} to={item.path} end={item.path === '/'} className="nav-link" aria-label={item.label}>
                  <item.icon size={20} aria-hidden="true" />
                  <span>{item.label}</span>
                  <span className="nav-tip" aria-hidden="true">{item.label}</span>
                </NavLink>
              ))}
            </div>
          )
        })}
      </nav>

      <div className="shell">
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
