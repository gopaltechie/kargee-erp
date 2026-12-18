import { createContext, useContext } from 'react'
import { Can, useAbility } from '@casl/react'
import type { AppAbility } from '../lib/ability'

export interface SessionUser {
  id: number
  username: string
  name: string
}

export interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn'
  user: SessionUser | null
  ability: AppAbility
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}

/** `<Can I="update" a="Customer">` works anywhere below `AuthProvider`, which supplies the ability through CASL's own provider. */
export { Can }

/** `useCan()('update', 'Customer')` for places that need a boolean rather than a wrapper. */
export function useCan(): (action: string, subject: string) => boolean {
  const ability = useAbility<AppAbility>()
  return (action, subject) => ability.can(action, subject)
}
