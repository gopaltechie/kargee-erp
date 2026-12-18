import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { LogOut, Menu, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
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
        <main id="main" className="mx-auto w-full max-w-7xl p-3 pb-12 lg:p-6 lg:pb-12">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

function isActive(pathname: string, path: string): boolean {
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)
}

function AppSidebar() {
  const { ability } = useAuth()
  const { isMobile, setOpenMobile } = useSidebar()
  const { pathname } = useLocation()

  // The drawer closes on route change; Esc and the backdrop are handled by the Sheet.
  useEffect(() => {
    setOpenMobile(false)
  }, [pathname, setOpenMobile])

  return (
    <Sidebar collapsible="icon" id="sidebar">
      <SidebarContent>
        <nav aria-label="Main">
          {NAV.map((group) => {
            const items = group.items.filter((item) => ability.can(...item.can))
            if (items.length === 0) return null
            return (
              <SidebarGroup key={group.title || 'top'}>
                {group.title ? <SidebarGroupLabel>{group.title}</SidebarGroupLabel> : null}
                <SidebarGroupContent>
                  <SidebarMenu>
                    {items.map((item) => (
                      <SidebarMenuItem key={item.path}>
                        <SidebarMenuButton asChild isActive={isActive(pathname, item.path)} tooltip={isMobile ? undefined : item.label} className="h-10">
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
      <SidebarRail />
    </Sidebar>
  )
}

function TopBar() {
  const { user, signOut } = useAuth()
  const { choice, setChoice } = useTheme()
  const { open, isMobile, openMobile, toggleSidebar } = useSidebar()
  const Brand = BRAND_ICON

  const nextTheme = choice === 'system' ? 'light' : choice === 'light' ? 'dark' : 'system'
  const ThemeIcon = choice === 'dark' ? Moon : choice === 'light' ? Sun : Monitor
  const expanded = isMobile ? openMobile : open
  const label = isMobile ? 'Open menu' : open ? 'Minify sidebar' : 'Expand sidebar'
  const ToggleIcon = isMobile ? Menu : open ? PanelLeftClose : PanelLeftOpen

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 print:hidden">
      <Button type="button" variant="ghost" size="icon" aria-label={label} aria-expanded={expanded} aria-controls="sidebar" onClick={toggleSidebar}>
        <ToggleIcon aria-hidden="true" />
      </Button>
      <Link to="/" className="inline-flex items-center gap-2 font-bold text-foreground no-underline">
        <Brand className="size-5.5" aria-hidden="true" /> Kargee ERP
      </Link>
      <span className="flex-1" />
      <Button type="button" variant="ghost" size="icon" onClick={() => setChoice(nextTheme)} aria-label={`Theme: ${choice}. Switch to ${nextTheme}`} title={`Theme: ${choice}`}>
        <ThemeIcon aria-hidden="true" />
      </Button>
      <span className="hidden text-muted-foreground lg:inline">{user?.name}</span>
      <Button type="button" variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Sign out" title="Sign out">
        <LogOut aria-hidden="true" />
      </Button>
    </header>
  )
}
