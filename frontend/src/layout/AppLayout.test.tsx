import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { API, renderApp, signedInAs } from '../test/render'
import { server } from '../test/server'
import { mockViewport } from '../test/viewport'

const emptyPage = HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 25 })

describe('app layout', () => {
  it('shows only the menu items the user may read', async () => {
    signedInAs([{ action: 'read', subject: 'Invoice' }, { action: 'read', subject: 'Customer' }])
    server.use(http.get(`${API}/invoices`, () => emptyPage))
    renderApp('/invoices')
    const menu = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(menu).getByRole('link', { name: 'Invoices' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Customers' })).toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Receipts' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('says access is restricted on a page the user may not open', async () => {
    signedInAs([{ action: 'read', subject: 'Invoice' }])
    renderApp('/users')
    expect(await screen.findByText(/access restricted/i)).toBeInTheDocument()
  })

  it('hides the New button without the create permission', async () => {
    signedInAs([{ action: 'read', subject: 'Invoice' }])
    server.use(http.get(`${API}/invoices`, () => emptyPage))
    renderApp('/invoices')
    await screen.findByRole('heading', { name: 'Invoices' })
    expect(screen.queryByRole('link', { name: /new invoice/i })).not.toBeInTheDocument()
  })

  it('minifies and expands the sidebar and remembers it', async () => {
    signedInAs([{ action: 'read', subject: 'Invoice' }])
    server.use(http.get(`${API}/invoices`, () => emptyPage))
    const { container } = renderApp('/invoices')
    const user = userEvent.setup()
    const toggle = await screen.findByRole('button', { name: /minify sidebar/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: /expand sidebar/i })).toHaveAttribute('aria-expanded', 'false')
    expect(container.querySelector('[data-slot="sidebar"]')).toHaveAttribute('data-state', 'collapsed')
    expect(window.localStorage.getItem('kargee.sidebar')).toBe('collapsed')
  })

  it('opens the drawer and closes it with Escape', async () => {
    mockViewport('mobile')
    signedInAs([{ action: 'read', subject: 'Invoice' }])
    server.use(http.get(`${API}/invoices`, () => emptyPage))
    renderApp('/invoices')
    const user = userEvent.setup()
    const open = await screen.findByRole('button', { name: /open menu/i })
    await user.click(open)
    expect(open).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('link', { name: 'Invoices' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(open).toHaveAttribute('aria-expanded', 'false')
  })
})
