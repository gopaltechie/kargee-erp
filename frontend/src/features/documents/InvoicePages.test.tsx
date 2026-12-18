import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { useMasterData } from '../../test/handlers'
import { ALL_RULES, API, renderApp, signedInAs } from '../../test/render'
import { server } from '../../test/server'

const challan = { id: 4, number: 'DC/26-27/0004', companyId: 1, customerId: 7 }

describe('invoice form', () => {
  it('starts from a challan, prices it, and shows live totals the way the server rounds them', async () => {
    signedInAs(ALL_RULES)
    useMasterData()
    server.use(
      http.get(`${API}/delivery-challans/4`, () => HttpResponse.json(challan)),
      http.get(`${API}/invoices/prefill`, () =>
        HttpResponse.json({
          lines: [{ dcId: 4, dcNumber: 'DC/26-27/0004', description: 'Single Jersey 30s', hsnId: 11, hsn: '6006', weight: '100.500', per: 'Kgs' }],
          warnings: [{ dcId: 4, message: 'DC/26-27/0004 is already billed on invoice INV/1' }],
        }),
      ),
      http.get(`${API}/delivery-challans`, () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 100 })),
    )
    renderApp('/invoices/new?dcIds=4')
    const user = userEvent.setup()

    expect(await screen.findByDisplayValue('Single Jersey 30s')).toBeInTheDocument()
    expect(screen.getByText(/already billed on invoice INV\/1/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Rate'), '150.25')
    await user.type(screen.getByLabelText('CGST %'), '2.5')
    await user.type(screen.getByLabelText('SGST %'), '2.5')

    // 100.500 x 150.25 = 15,100.125 -> 15,100.13 (half up); each 2.5% = 377.50; gross 15,855.13 -> net 15,855 (rounded off -0.13)
    const totals = screen.getByLabelText('Invoice totals')
    expect(within(totals).getByText('Taxable amount').nextSibling).toHaveTextContent('15,100.13')
    expect(within(totals).getByText('Net amount').nextSibling).toHaveTextContent('15,855.00')
    expect(within(totals).getByText('Rounded off').nextSibling).toHaveTextContent('-0.13')
    expect(screen.getByText(/Fifteen Thousand Eight Hundred Fifty Five/)).toBeInTheDocument()
  })

  it('shows server problems next to the line they belong to', async () => {
    signedInAs(ALL_RULES)
    useMasterData()
    server.use(
      http.post(`${API}/invoices`, () =>
        HttpResponse.json(
          { status: 422, code: 'VALIDATION', detail: 'Validation failed', errors: [{ field: 'lines.0.rate', message: 'must be a number with at most 2 decimal places' }, { field: 'customerId', message: 'is required' }] },
          { status: 422 },
        ),
      ),
    )
    renderApp('/invoices/new')
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Description'), 'Fabric')
    await user.type(screen.getByLabelText('Weight'), '10')
    await user.type(screen.getByLabelText('Rate'), '1.234')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Line 1: rate must be a number with at most 2 decimal places')).toBeInTheDocument()
    expect(screen.getByText('is required')).toBeInTheDocument()
  })

  it('a cancelled invoice is read-only', async () => {
    signedInAs(ALL_RULES)
    useMasterData()
    server.use(
      http.get(`${API}/invoices/9`, () =>
        HttpResponse.json({
          id: 9, number: 'INV/26-27/0009', invoiceDate: '2026-12-01', companyId: 1, company: 'Kargee Knits', customerId: 7, customer: 'Acme Garments',
          paymentTerms: null, supplierRef: null, otherReference: null, buyerOrderNo: null, buyerDate: null, despatchDocNo: null, despatchedThrough: null,
          destination: null, deliveryNoteDate: null, deliveryDetails: null, cgstPercent: null, sgstPercent: null, igstPercent: '5.00',
          totalWeight: '10.000', totalAmount: '100.00', cgstAmount: '0.00', sgstAmount: '0.00', igstAmount: '5.00', totalTaxAmount: '5.00', roundedOff: '0.00', netAmount: '105.00',
          outstanding: '0.00', status: 'cancelled', cancelledAt: '2026-12-02T00:00:00Z',
          lines: [{ dcId: null, dcNumber: null, description: 'Fabric', hsnId: 11, weight: '10.000', rate: '10.00', per: 'Kgs', amount: '100.00' }],
          receipts: [], warnings: [],
        }),
      ),
    )
    renderApp('/invoices/9')
    expect(await screen.findByText(/this invoice is cancelled/i)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /cancel invoice/i })).not.toBeInTheDocument()
  })
})
