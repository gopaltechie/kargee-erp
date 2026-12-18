import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, clearTokens, hasStoredSession, refreshSession, setSessionEndedHandler, signIn as apiSignIn, signOut as apiSignOut } from '../lib/api'
import { type AppAbility, type AppRule, buildAbility, emptyAbility } from '../lib/ability'
import { AbilityProvider } from '@casl/react'
import { AuthContext, type AuthState, type SessionUser } from './auth-context'

interface Profile {
  user: SessionUser
  rules: AppRule[]
}

/** Restores the session on load (refresh token from sessionStorage), then builds the ability from `GET /auth/me`. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<AuthState['status']>(hasStoredSession() ? 'loading' : 'signedOut')
  const [user, setUser] = useState<SessionUser | null>(null)
  const [ability, setAbility] = useState<AppAbility>(emptyAbility)

  const loadProfile = useCallback(async () => {
    const profile = await api.get<Profile>('/auth/me')
    setUser(profile.user)
    setAbility(buildAbility(profile.rules))
    setStatus('signedIn')
  }, [])

  const endSession = useCallback(() => {
    clearTokens()
    setUser(null)
    setAbility(emptyAbility())
    setStatus('signedOut')
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    setSessionEndedHandler(endSession)
    return () => setSessionEndedHandler(null)
  }, [endSession])

  useEffect(() => {
    if (!hasStoredSession()) return
    let cancelled = false
    void (async () => {
      try {
        if (!(await refreshSession())) throw new Error('no session')
        await loadProfile()
      } catch {
        if (!cancelled) endSession()
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loadProfile, endSession])

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      ability,
      signIn: async (username, password) => {
        await apiSignIn(username, password)
        await loadProfile()
      },
      signOut: async () => {
        try {
          await apiSignOut()
        } finally {
          endSession()
        }
      },
    }),
    [status, user, ability, loadProfile, endSession],
  )

  return (
    <AuthContext.Provider value={value}>
      <AbilityProvider value={ability}>{children}</AbilityProvider>
    </AuthContext.Provider>
  )
}
