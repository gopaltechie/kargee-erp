import { type FormEvent, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { ApiError } from '../lib/api'
import { TextField } from '../ui/Field'
import { ErrorNotice } from '../ui/Notice'
import { useAuth } from './auth-context'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import { Card, CardContent } from '@/components/ui/card'

export function LoginPage() {
  const { status, signIn } = useAuth()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  if (status === 'signedIn') {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from ?? '/'} replace />
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(username.trim(), password)
    } catch (caught) {
      setError(caught)
    } finally {
      setBusy(false)
    }
  }

  const tooMany = error instanceof ApiError && error.status === 429

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-sm gap-0 py-4 shadow-md">
        <CardContent className="px-4">
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-3">
          <h1 className="mb-1">Sign in to Kargee ERP</h1>
          {error ? (
            tooMany ? (
              <Alert variant="destructive" className="mb-3"><div>Too many attempts. Wait a minute and try again.</div></Alert>
            ) : (
              <ErrorNotice error={error instanceof ApiError && error.status === 401 ? new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong username or password') : error} />
            )
          ) : null}
          <TextField label="Username" value={username} onChange={setUsername} autoComplete="username" required />
          <TextField label="Password" value={password} onChange={setPassword} type="password" autoComplete="current-password" required />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !username.trim() || !password}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </div>
        </form>
        </CardContent>
      </Card>
    </main>
  )
}
