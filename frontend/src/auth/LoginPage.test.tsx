import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, renderApp } from '../test/render'
import { server } from '../test/server'

describe('login', () => {
  it('sends a signed-out visitor to the login page', async () => {
    renderApp('/invoices')
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument()
  })

  it('signs in and lands on the dashboard', async () => {
    server.use(
      http.post(`${API}/auth/login`, () => HttpResponse.json({ accessToken: 'a', refreshToken: 'r' })),
      http.get(`${API}/auth/me`, () => HttpResponse.json({ user: { id: 1, username: 'tester', name: 'Test User' }, rules: [{ action: 'read', subject: 'Dashboard' }] })),
      http.get(`${API}/dashboard`, () =>
        HttpResponse.json({ period: { from: '2026-04-01', to: '2026-12-18' }, invoices: 3, receipts: 2, grns: 1, challans: 4, salesTotal: '125000.00', outstandingTotal: '40000.00', unbilledChallans: 1 }),
      ),
      http.get(`${API}/companies`, () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 200 })),
    )
    renderApp('/login')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/username/i), 'tester')
    await user.type(screen.getByLabelText(/password/i), 'a-local-test-password')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(await screen.findByText('1,25,000.00')).toBeInTheDocument()
  })

  it('shows a plain message for a wrong password', async () => {
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.json({ status: 401, code: 'INVALID_CREDENTIALS', detail: 'Invalid credentials' }, { status: 401 })))
    renderApp('/login')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText(/username/i), 'tester')
    await user.type(screen.getByLabelText(/password/i), 'not-the-password')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password')
  })
})
