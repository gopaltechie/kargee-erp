import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from './auth-context'
import { Alert } from '@/components/ui/alert'

/** Sends signed-out visitors to the login page and remembers where they were going. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') {
    return (
      <p className="p-8 text-center text-muted-foreground" role="status">
        Loading…
      </p>
    )
  }
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <>{children}</>
}

/** Shows a page only when the signed-in user's ability allows it. A hidden menu item is convenience; this is the route check. */
export function RequireAbility({ action, subject, children }: { action: string; subject: string; children: ReactNode }) {
  const { ability } = useAuth()
  if (!ability.can(action, subject)) {
    return (
      <Alert variant="destructive">
        <div>Access restricted. You do not have permission to open this page.</div>
      </Alert>
    )
  }
  return <>{children}</>
}
