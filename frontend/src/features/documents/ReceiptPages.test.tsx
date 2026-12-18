import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { useMasterData } from '../../test/handlers'
import { ALL_RULES, API, renderApp, signedInAs } from '../../test/render'
import { server } from '../../test/server'

describe('receipt form', () => {
  it('ticking an invoice fills its outstanding balance, and sends only the ticked invoices', async () => {
    signedInAs(ALL_RULES)
    useMasterData()
    let sent: unknown
    server.use(
      http.get(`${API}/receipts/open-invoices`, () =>
        HttpResponse.json([
          { invoiceId: 21, number: 'INV/26-27/0021', invoiceDate: '2026-11-01', invoiceAmount: '10000.00', outstanding: '4000.00', appliedByThisReceipt: '0.00' },
          { invoiceId: 22, number: 'INV/26-27/0022', invoiceDate: '2026-11-15', invoiceAmount: '5000.00', outstanding: '5000.00', appliedByThisReceipt: '0.00' },
        ]),
      ),
      http.post(`${API}/receipts`, async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({ status: 422, code: 'VALIDATION', detail: 'stop here', errors: [] }, { status: 422 })
      }),
    )
    renderApp('/receipts/new')
    const user = userEvent.setup()
    await screen.findByRole('option', { name: 'Kargee Knits' })
    await user.selectOptions(screen.getByRole('combobox', { name: /^Company/ }), '1')
    await screen.findByRole('option', { name: 'Acme Garments' })
    await user.selectOptions(screen.getByRole('combobox', { name: /^Customer/ }), '7')

    await user.click(await screen.findByRole('checkbox', { name: 'Settle INV/26-27/0021' }))
    expect(screen.getByLabelText('Received for INV/26-27/0021')).toHaveValue('4000.00')
    expect(screen.getByLabelText('Received for INV/26-27/0022')).toBeDisabled()

    await user.clear(screen.getByLabelText('Received for INV/26-27/0021'))
    await user.type(screen.getByLabelText('Received for INV/26-27/0021'), '4500')
    expect(await screen.findByText(/more than the outstanding/i)).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Received for INV/26-27/0021'))
    await user.type(screen.getByLabelText('Received for INV/26-27/0021'), '3900')
    await user.type(screen.getByLabelText('Discount for INV/26-27/0021'), '100')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await screen.findByText('stop here')
    expect(sent).toMatchObject({ companyId: 1, customerId: 7, paymentMode: 'cash', lines: [{ invoiceId: 21, receivedAmount: '3900', debitCharges: '100' }] })
  })
})
