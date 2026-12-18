import type { JSX } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { LoginPage } from './auth/LoginPage'
import { RequireAbility, RequireAuth } from './auth/RequireAuth'
import { NotFound } from './layout/NotFound'
import { AppLayout } from './layout/AppLayout'
import { RoleFormPage, RoleList, UserFormPage, UserList } from './features/access/AccessPages'
import { CustomerForm, CustomerList } from './features/customers/CustomerPages'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { ChallanFormPage, ChallanList } from './features/documents/ChallanPages'
import { ContractFormPage, ContractList } from './features/documents/ContractPages'
import { CostSheetFormPage, CostSheetList } from './features/documents/CostSheetPages'
import { GrnFormPage, GrnList } from './features/documents/GrnPages'
import { InvoiceFormPage, InvoiceList } from './features/documents/InvoicePages'
import { PurchaseOrderFormPage, PurchaseOrderList } from './features/documents/PurchaseOrderPages'
import { QuoteFormPage, QuoteList } from './features/documents/QuotePages'
import { ReceiptFormPage, ReceiptList } from './features/documents/ReceiptPages'
import { CompanyFormPage, CompanyList, MachineFormPage, MachineList, SupplierFormPage, SupplierList } from './features/masters/MasterPages'
import { LookupsPage } from './features/masters/LookupsPage'
import { NumberingPage } from './features/masters/NumberingPage'
import { OutstandingPage, TallyPage } from './features/reports/ReportPages'
import { ErrorBoundary } from './ui/ErrorBoundary'

/** A list page at `/x`, and its form at `/x/new` and `/x/:id`, each behind the matching permission. */
function crud(path: string, subject: string, List: () => JSX.Element, Form: () => JSX.Element): RouteObject[] {
  const guard = (action: string, element: JSX.Element) => <RequireAbility action={action} subject={subject}>{element}</RequireAbility>
  return [
    { path, element: guard('read', <List />) },
    { path: `${path}/new`, element: guard('create', <Form />) },
    { path: `${path}/:id`, element: guard('read', <Form />) },
  ]
}

const page = (subject: string, element: JSX.Element, action = 'read') => <RequireAbility action={action} subject={subject}>{element}</RequireAbility>

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  {
    element: (
      <RequireAuth>
        <ErrorBoundary>
          <AppLayout />
        </ErrorBoundary>
      </RequireAuth>
    ),
    children: [
      { index: true, element: page('Dashboard', <DashboardPage />) },
      ...crud('/quotes', 'Quote', QuoteList, QuoteFormPage),
      ...crud('/contracts', 'Contract', ContractList, ContractFormPage),
      ...crud('/grns', 'Grn', GrnList, GrnFormPage),
      ...crud('/challans', 'Dc', ChallanList, ChallanFormPage),
      ...crud('/invoices', 'Invoice', InvoiceList, InvoiceFormPage),
      ...crud('/receipts', 'Receipt', ReceiptList, ReceiptFormPage),
      ...crud('/purchase-orders', 'Po', PurchaseOrderList, PurchaseOrderFormPage),
      ...crud('/cost-efficiency', 'Costeff', CostSheetList, CostSheetFormPage),
      { path: '/reports/tally', element: page('TallyReport', <TallyPage />) },
      { path: '/reports/outstanding', element: page('OutstandingReport', <OutstandingPage />) },
      ...crud('/customers', 'Customer', CustomerList, CustomerForm),
      ...crud('/companies', 'Company', CompanyList, CompanyFormPage),
      ...crud('/machines', 'Machine', MachineList, MachineFormPage),
      ...crud('/suppliers', 'Supplier', SupplierList, SupplierFormPage),
      { path: '/lookups', element: page('Lookup', <LookupsPage />) },
      { path: '/numbering', element: page('Numbering', <NumberingPage />) },
      ...crud('/users', 'User', UserList, UserFormPage),
      ...crud('/roles', 'Role', RoleList, RoleFormPage),
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]
