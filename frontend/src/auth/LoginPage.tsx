import { type FormEvent, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { ApiError } from '../lib/api'
import { TextField } from '../ui/Field'
import { ErrorNotice } from '../ui/Notice'
import { useAuth } from './auth-context'
import { Button } from '@/components/ui/button'
import { Shirt } from 'lucide-react'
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
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
      <section className="hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex" aria-hidden="true">
        <span className="flex items-center gap-3 text-sidebar-accent-foreground">
          <span className="grid size-10 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
            <Shirt className="size-6" />
          </span>
          <span className="text-lg font-semibold">Kargee ERP</span>
        </span>
        <span className="grid max-w-md gap-3">
          <span className="text-3xl leading-tight font-semibold text-sidebar-accent-foreground">Yarn in, fabric out, invoice by the kilo.</span>
          <span className="text-sm text-sidebar-foreground/80">Quotes, contracts, goods received, challans, GST invoices and receipts for a knitting job-work business, in one place.</span>
        </span>
        <span className="text-xs text-sidebar-foreground/60">Authorised users only. Activity is recorded.</span>
      </section>
      <section className="grid place-items-center bg-background p-4">
        <Card className="w-full max-w-sm gap-0 rounded-md py-0 shadow-md">
          <div className="border-b bg-muted/60 px-5 py-3">
            <h1>Sign in</h1>
            <p className="text-[0.8125rem] text-muted-foreground">Use your Kargee ERP account.</p>
          </div>
          <CardContent className="px-5 py-5">
            <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-3">
  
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
      </section>
    </main>
  )
}
