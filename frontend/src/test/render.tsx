import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthProvider } from '../auth/AuthProvider'
import { routes } from '../routes'
import { ThemeProvider } from '../theme/ThemeProvider'
import type { AppRule } from '../lib/ability'
import { server } from './server'

export const API = 'http://api.test/v1'

/** Every permission the app screens check, for tests that only care about the page itself. */
export const ALL_RULES: AppRule[] = [{ action: 'manage', subject: 'all' }]

/** Signs the test user in: a stored refresh token, `/auth/refresh` and `/auth/me`. */
export function signedInAs(rules: AppRule[], name = 'Test User'): void {
  window.sessionStorage.setItem('kargee.refresh', 'stored-refresh')
  server.use(
    http.post(`${API}/auth/refresh`, () => HttpResponse.json({ accessToken: 'access-1', refreshToken: 'refresh-2' })),
    http.get(`${API}/auth/me`, () => HttpResponse.json({ user: { id: 1, username: 'tester', name }, rules })),
  )
}

/** Renders the real route table with the real providers at `path`. */
export function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
}
