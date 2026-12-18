import { useParams } from 'react-router'
import { CellInput, CheckField, DateField, TextAreaField, TextField } from '../../ui/Field'
import { EditorFrame } from '../../ui/EditorFrame'
import { LinesEditor } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { useEditor } from '../../data/useEditor'
import { formatDate } from '../../lib/format'
import { str } from '../shared'
import { Panel } from '@/ui/Panel'

const recordId = (id: string | undefined) => (id && id !== 'new' ? Number(id) : undefined)

// ---------------------------------------------------------------- Companies

interface Company {
  id: number
  name: string
  address: string | null
  state: string | null
  phone: string | null
  mobile: string | null
  fax: string | null
  email: string | null
  gstin: string | null
  pan: string | null
  cstNo: string | null
  tinNo: string | null
  accountName: string | null
  bankName: string | null
  accountNo: string | null
  ifscCode: string | null
}

const COMPANY_FIELDS = ['name', 'address', 'state', 'phone', 'mobile', 'fax', 'email', 'gstin', 'pan', 'cstNo', 'tinNo', 'accountName', 'bankName', 'accountNo', 'ifscCode'] as const
type CompanyForm = Record<(typeof COMPANY_FIELDS)[number], string>

const emptyCompany = (): CompanyForm => Object.fromEntries(COMPANY_FIELDS.map((field) => [field, ''])) as CompanyForm
const companyFromServer = (company: Company): CompanyForm => Object.fromEntries(COMPANY_FIELDS.map((field) => [field, str(company[field])])) as CompanyForm
const companyPayload = (form: CompanyForm): CompanyForm => form

export function CompanyList() {
  return (
    <ListPage<Company>
      title="Companies"
      noun="company"
      path="/companies"
      basePath="/companies"
      subject="Company"
      deletable
      openLabel={(row) => row.name}
      columns={[
        { key: 'name', header: 'Name', render: (row) => row.name },
        { key: 'state', header: 'State', render: (row) => row.state ?? '' },
        { key: 'gstin', header: 'GSTIN', render: (row) => row.gstin ?? '' },
        { key: 'pan', header: 'PAN', render: (row) => row.pan ?? '' },
      ]}
    />
  )
}

export function CompanyFormPage() {
  const { id } = useParams()
  const editor = useEditor<CompanyForm, Company>({ path: '/companies', route: '/companies', id: recordId(id), empty: emptyCompany, fromServer: companyFromServer, toPayload: companyPayload })
  const { form, patch, fieldErrors: errors } = editor
  const text = (field: keyof CompanyForm, label: string, extra: { required?: boolean; hint?: string; maxLength?: number } = {}) => (
    <TextField label={label} value={form[field]} onChange={(value) => patch({ [field]: value })} error={errors[field]} {...extra} />
  )
  return (
    <EditorFrame title={editor.isNew ? 'New company' : (editor.doc?.name ?? 'Company')} backTo="/companies" backLabel="Companies" subject="Company" isNew={editor.isNew} loading={editor.loading} saving={editor.saving} saved={editor.saved} error={editor.error} onSave={() => void editor.save()}>
      <Panel>
        <h2>Details printed on the invoice</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {text('name', 'Name', { required: true, maxLength: 150 })}
          {text('address', 'Address')}
          {text('state', 'State')}
          {text('gstin', 'GSTIN', { maxLength: 15 })}
          {text('pan', 'PAN', { maxLength: 10 })}
          {text('cstNo', 'CST no')}
          {text('tinNo', 'TIN no')}
          {text('phone', 'Phone')}
          {text('mobile', 'Mobile')}
          {text('fax', 'Fax')}
          {text('email', 'Email')}
        </div>
      </Panel>
      <Panel>
        <h2>Bank details</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {text('accountName', 'Account name')}
          {text('bankName', 'Bank')}
          {text('accountNo', 'Account no')}
          {text('ifscCode', 'IFSC', { maxLength: 11, hint: 'For example HDFC0001234' })}
        </div>
      </Panel>
    </EditorFrame>
  )
}

// ---------------------------------------------------------------- Machines

interface Machine {
  id: number
  name: string
  make: string | null
  serial: string | null
  serviceDate: string | null
  remarks: string | null
}

interface MachineForm {
  name: string
  make: string
  serial: string
  serviceDate: string
  remarks: string
}

const emptyMachine = (): MachineForm => ({ name: '', make: '', serial: '', serviceDate: '', remarks: '' })
const machineFromServer = (machine: Machine): MachineForm => ({ name: machine.name, make: str(machine.make), serial: str(machine.serial), serviceDate: str(machine.serviceDate), remarks: str(machine.remarks) })
const machinePayload = (form: MachineForm) => ({ ...form, serviceDate: form.serviceDate || null })

export function MachineList() {
  return (
    <ListPage<Machine>
      title="Machines"
      noun="machine"
      path="/machines"
      basePath="/machines"
      subject="Machine"
      deletable
      openLabel={(row) => row.name}
      columns={[
        { key: 'name', header: 'Name', render: (row) => row.name },
        { key: 'make', header: 'Make', render: (row) => row.make ?? '' },
        { key: 'serial', header: 'Serial', render: (row) => row.serial ?? '' },
        { key: 'service', header: 'Service date', render: (row) => formatDate(row.serviceDate) },
      ]}
    />
  )
}

export function MachineFormPage() {
  const { id } = useParams()
  const editor = useEditor<MachineForm, Machine>({ path: '/machines', route: '/machines', id: recordId(id), empty: emptyMachine, fromServer: machineFromServer, toPayload: machinePayload })
  const { form, patch, fieldErrors: errors } = editor
  return (
    <EditorFrame title={editor.isNew ? 'New machine' : (editor.doc?.name ?? 'Machine')} backTo="/machines" backLabel="Machines" subject="Machine" isNew={editor.isNew} loading={editor.loading} saving={editor.saving} saved={editor.saved} error={editor.error} onSave={() => void editor.save()}>
      <Panel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Name" value={form.name} onChange={(name) => patch({ name })} error={errors.name} required hint="Names may repeat" />
          <TextField label="Make" value={form.make} onChange={(make) => patch({ make })} error={errors.make} />
          <TextField label="Serial" value={form.serial} onChange={(serial) => patch({ serial })} error={errors.serial} />
          <DateField label="Service date" value={form.serviceDate} onChange={(serviceDate) => patch({ serviceDate })} error={errors.serviceDate} />
        </div>
        <TextAreaField label="Remarks" value={form.remarks} onChange={(remarks) => patch({ remarks })} error={errors.remarks} maxLength={1000} />
      </Panel>
    </EditorFrame>
  )
}

// ---------------------------------------------------------------- Suppliers

interface BankAccount {
  accountName: string | null
  accountNo: string | null
  accountType: string | null
  bankName: string | null
  branch: string | null
  ifscCode: string | null
}

interface Supplier {
  id: number
  name: string
  contactPerson: string | null
  address: string | null
  city: string | null
  pincode: string | null
  state: string | null
  phone: string | null
  mobile: string | null
  email: string | null
  gstin: string | null
  pan: string | null
  active: boolean
  bankAccounts: BankAccount[]
}

const SUPPLIER_FIELDS = ['name', 'contactPerson', 'address', 'city', 'pincode', 'state', 'phone', 'mobile', 'email', 'gstin', 'pan'] as const
type BankForm = { [K in keyof BankAccount]: string }
type SupplierForm = Record<(typeof SUPPLIER_FIELDS)[number], string> & { active: boolean; bankAccounts: BankForm[] }

const emptyBank = (): BankForm => ({ accountName: '', accountNo: '', accountType: '', bankName: '', branch: '', ifscCode: '' })
const emptySupplier = (): SupplierForm => ({ ...(Object.fromEntries(SUPPLIER_FIELDS.map((field) => [field, ''])) as Record<(typeof SUPPLIER_FIELDS)[number], string>), active: true, bankAccounts: [] })
const supplierFromServer = (supplier: Supplier): SupplierForm => ({
  ...(Object.fromEntries(SUPPLIER_FIELDS.map((field) => [field, str(supplier[field])])) as Record<(typeof SUPPLIER_FIELDS)[number], string>),
  active: supplier.active,
  bankAccounts: supplier.bankAccounts.map((account) => ({
    accountName: str(account.accountName), accountNo: str(account.accountNo), accountType: str(account.accountType),
    bankName: str(account.bankName), branch: str(account.branch), ifscCode: str(account.ifscCode),
  })),
})
const supplierPayload = (form: SupplierForm): SupplierForm => form

export function SupplierList() {
  return (
    <ListPage<Supplier>
      title="Suppliers"
      noun="supplier"
      path="/suppliers"
      basePath="/suppliers"
      subject="Supplier"
      deletable
      openLabel={(row) => row.name}
      columns={[
        { key: 'name', header: 'Name', render: (row) => row.name },
        { key: 'city', header: 'City', render: (row) => row.city ?? '' },
        { key: 'gstin', header: 'GSTIN', render: (row) => row.gstin ?? '' },
        { key: 'mobile', header: 'Mobile', render: (row) => row.mobile ?? '' },
      ]}
    />
  )
}

export function SupplierFormPage() {
  const { id } = useParams()
  const editor = useEditor<SupplierForm, Supplier>({ path: '/suppliers', route: '/suppliers', id: recordId(id), empty: emptySupplier, fromServer: supplierFromServer, toPayload: supplierPayload })
  const { form, patch, fieldErrors: errors } = editor
  const text = (field: (typeof SUPPLIER_FIELDS)[number], label: string, extra: { required?: boolean; maxLength?: number } = {}) => (
    <TextField label={label} value={form[field]} onChange={(value) => patch({ [field]: value })} error={errors[field]} {...extra} />
  )
  const bankCell = (field: keyof BankForm, label: string) => (line: BankForm, index: number, set: (changes: Partial<BankForm>) => void) => (
    <CellInput label={label} value={line[field]} onChange={(value) => set({ [field]: value })} error={cellError(errors, 'bankAccounts', index, field)} />
  )
  return (
    <EditorFrame title={editor.isNew ? 'New supplier' : (editor.doc?.name ?? 'Supplier')} backTo="/suppliers" backLabel="Suppliers" subject="Supplier" isNew={editor.isNew} loading={editor.loading} saving={editor.saving} saved={editor.saved} error={editor.error} onSave={() => void editor.save()}>
      <Panel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {text('name', 'Name', { required: true, maxLength: 150 })}
          {text('contactPerson', 'Contact person')}
          {text('address', 'Address')}
          {text('city', 'City')}
          {text('state', 'State')}
          {text('pincode', 'Pincode', { maxLength: 6 })}
          {text('phone', 'Phone')}
          {text('mobile', 'Mobile')}
          {text('email', 'Email')}
          {text('gstin', 'GSTIN', { maxLength: 15 })}
          {text('pan', 'PAN', { maxLength: 10 })}
          <CheckField label="Active" checked={form.active} onChange={(active) => patch({ active })} />
        </div>
      </Panel>
      <Panel>
        <LinesEditor<BankForm>
          title="Bank accounts"
          lines={form.bankAccounts}
          onChange={(bankAccounts) => patch({ bankAccounts })}
          newLine={emptyBank}
          errorPrefix="bankAccounts"
          fieldErrors={errors}
          minLines={0}
          addLabel="Add bank account"
          columns={[
            { header: 'Account name', render: bankCell('accountName', 'Account name') },
            { header: 'Account no', render: bankCell('accountNo', 'Account no') },
            { header: 'Type', render: bankCell('accountType', 'Account type') },
            { header: 'Bank', render: bankCell('bankName', 'Bank') },
            { header: 'Branch', render: bankCell('branch', 'Branch') },
            { header: 'IFSC', render: bankCell('ifscCode', 'IFSC') },
          ]}
        />
      </Panel>
    </EditorFrame>
  )
}
