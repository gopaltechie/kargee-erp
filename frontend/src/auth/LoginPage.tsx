import { type FormEvent, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { ApiError } from '../lib/api'
import { TextField } from '../ui/Field'
import { ErrorNotice } from '../ui/Notice'
import { useAuth } from './auth-context'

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
    <main className="login">
      <form className="card" onSubmit={(event) => void submit(event)} noValidate>
        <h1>Sign in to Kargee ERP</h1>
        {error ? (
          tooMany ? (
            <div className="notice error" role="alert">Too many attempts. Wait a minute and try again.</div>
          ) : (
            <ErrorNotice error={error instanceof ApiError && error.status === 401 ? new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong username or password') : error} />
          )
        ) : null}
        <TextField label="Username" value={username} onChange={setUsername} autoComplete="username" required />
        <TextField label="Password" value={password} onChange={setPassword} type="password" autoComplete="current-password" required />
        <div className="form-actions">
          <button type="submit" className="btn primary" disabled={busy || !username.trim() || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </div>
      </form>
    </main>
  )
}
