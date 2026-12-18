import { Fragment } from 'react'
import { Link, useLocation } from 'react-router'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'
import { NAV } from './nav'

interface Crumb {
  label: string
  to?: string
}

/** Module › page › record, worked out from the menu config and the address. */
function crumbsFor(pathname: string): Crumb[] {
  if (pathname === '/') return [{ label: 'Dashboard' }]
  for (const group of NAV) {
    const item = group.items.find((entry) => entry.path !== '/' && (pathname === entry.path || pathname.startsWith(`${entry.path}/`)))
    if (!item) continue
    const rest = pathname.slice(item.path.length).replace(/^\//, '')
    const crumbs: Crumb[] = []
    if (group.title) crumbs.push({ label: group.title })
    crumbs.push(rest ? { label: item.label, to: item.path } : { label: item.label })
    if (rest) crumbs.push({ label: rest === 'new' ? 'New' : 'Details' })
    return crumbs
  }
  return [{ label: 'Kargee ERP' }]
}

export function Breadcrumbs() {
  const { pathname } = useLocation()
  const crumbs = crumbsFor(pathname)
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap text-[0.8125rem] sm:gap-1.5">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              <BreadcrumbItem className={last ? 'min-w-0' : 'max-sm:hidden'}>
                {last ? (
                  <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                ) : crumb.to ? (
                  <BreadcrumbLink asChild>
                    <Link to={crumb.to}>{crumb.label}</Link>
                  </BreadcrumbLink>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </BreadcrumbItem>
              {last ? null : <BreadcrumbSeparator className="max-sm:hidden" />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
