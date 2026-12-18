import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { LogOut, Menu, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { useAuth } from '../auth/auth-context'
import { useTheme } from '../theme/theme-context'
import { Breadcrumbs } from './Breadcrumbs'
import { BRAND_ICON, NAV } from './nav'
import { usePersistedSidebar } from './useSidebar'

/** The one shell around every signed-in page: shadcn Sidebar (docked or icon rail, a drawer on phones and tablets), top bar and content. */
export function AppLayout() {
  const [open, setOpen] = usePersistedSidebar()
  return (
    <SidebarProvider open={open} onOpenChange={setOpen}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <TopBar />
        <main id="main" className="mx-auto w-full max-w-[1680px] px-4 pt-4 pb-12 lg:px-6 lg:pt-5">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

function initials(name: string | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase() || '?'
}

function isActive(pathname: string, path: string): boolean {
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)
}

function AppSidebar() {
  const { ability, user } = useAuth()
  const { isMobile, setOpenMobile } = useSidebar()
  const Brand = BRAND_ICON
  const { pathname } = useLocation()

  // The drawer closes on route change; Esc and the backdrop are handled by the Sheet.
  useEffect(() => {
    setOpenMobile(false)
  }, [pathname, setOpenMobile])

  return (
    <Sidebar collapsible="icon" id="sidebar">
      <SidebarHeader className="h-12 flex-row items-center gap-2.5 border-b border-sidebar-border px-3 py-0">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
          <Brand className="size-5" aria-hidden="true" />
        </span>
        <span className="grid min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate text-sm font-semibold text-sidebar-accent-foreground">Kargee ERP</span>
          <span className="truncate text-[0.6875rem] text-sidebar-foreground/70">Knitting job work</span>
        </span>
      </SidebarHeader>
      <SidebarContent className="py-1">
        <nav aria-label="Main">
          {NAV.map((group) => {
            const items = group.items.filter((item) => ability.can(...item.can))
            if (items.length === 0) return null
            return (
              <SidebarGroup key={group.title || 'top'} className="px-2 py-1">
                {group.title ? <SidebarGroupLabel className="h-7 text-[0.6875rem] font-semibold tracking-wider text-sidebar-foreground/55 uppercase">{group.title}</SidebarGroupLabel> : null}
                <SidebarGroupContent>
                  <SidebarMenu>
                    {items.map((item) => (
                      <SidebarMenuItem key={item.path}>
                        <SidebarMenuButton asChild isActive={isActive(pathname, item.path)} tooltip={isMobile ? undefined : item.label} className="h-10 text-[0.8125rem] data-[active=true]:font-semibold data-[active=true]:shadow-[inset_3px_0_0_var(--sidebar-primary)] lg:h-8">
                          <NavLink to={item.path} end={item.path === '/'} aria-label={item.label}>
                            <item.icon aria-hidden="true" />
                            <span>{item.label}</span>
                          </NavLink>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )
          })}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-2 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-2 px-1">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground" aria-hidden="true">
            {initials(user?.name)}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-xs font-medium text-sidebar-accent-foreground">{user?.name}</span>
            <span className="block truncate text-[0.6875rem] text-sidebar-foreground/70">Signed in</span>
          </span>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

function TopBar() {
  const { user, signOut } = useAuth()
  const { choice, setChoice } = useTheme()
  const { open, isMobile, openMobile, toggleSidebar } = useSidebar()

  const nextTheme = choice === 'system' ? 'light' : choice === 'light' ? 'dark' : 'system'
  const ThemeIcon = choice === 'dark' ? Moon : choice === 'light' ? Sun : Monitor
  const expanded = isMobile ? openMobile : open
  const label = isMobile ? 'Open menu' : open ? 'Minify sidebar' : 'Expand sidebar'
  const ToggleIcon = isMobile ? Menu : open ? PanelLeftClose : PanelLeftOpen

  return (
    <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b bg-card px-3 shadow-xs print:hidden">
      <Button type="button" variant="ghost" size="icon" aria-label={label} aria-expanded={expanded} aria-controls="sidebar" onClick={toggleSidebar}>
        <ToggleIcon aria-hidden="true" />
      </Button>
      <Link to="/" className="inline-flex items-center gap-2 font-semibold text-foreground no-underline lg:hidden">
        Kargee ERP
      </Link>
      <div className="hidden min-w-0 flex-1 lg:block">
        <Breadcrumbs />
      </div>
      <span className="flex-1 lg:hidden" />
      <Button type="button" variant="ghost" size="icon" onClick={() => setChoice(nextTheme)} aria-label={`Theme: ${choice}. Switch to ${nextTheme}`} title={`Theme: ${choice}`}>
        <ThemeIcon aria-hidden="true" />
      </Button>
      <span className="hidden border-l pl-3 text-[0.8125rem] font-medium lg:inline">{user?.name}</span>
      <Button type="button" variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Sign out" title="Sign out">
        <LogOut aria-hidden="true" />
      </Button>
    </header>
  )
}
