import { useParams } from 'react-router'
import { CheckField, CellInput, TextField } from '../../ui/Field'
import { EditorFrame } from '../../ui/EditorFrame'
import { LinesEditor } from '../../ui/LinesEditor'
import { cellError } from '../../ui/line-errors'
import { ListPage } from '../../ui/ListPage'
import { useEditor } from '../../data/useEditor'
import { str } from '../shared'
import { Panel } from '@/ui/Panel'
import { StatusBadge } from '@/ui/StatusBadge'

interface Contact {
  id?: number
  name: string
  mobile: string | null
  designation: string | null
}

interface Customer {
  id: number
  name: string
  address: string | null
  city: string | null
  pincode: string | null
  phone: string | null
  mobile: string | null
  fax: string | null
  email: string | null
  gstin: string | null
  active: boolean
  contacts: Contact[]
}

interface ContactForm {
  name: string
  mobile: string
  designation: string
}

interface CustomerForm {
  name: string
  address: string
  city: string
  pincode: string
  phone: string
  mobile: string
  fax: string
  email: string
  gstin: string
  active: boolean
  contacts: ContactForm[]
}

const empty = (): CustomerForm => ({ name: '', address: '', city: '', pincode: '', phone: '', mobile: '', fax: '', email: '', gstin: '', active: true, contacts: [] })

const fromServer = (customer: Customer): CustomerForm => ({
  name: customer.name,
  address: str(customer.address),
  city: str(customer.city),
  pincode: str(customer.pincode),
  phone: str(customer.phone),
  mobile: str(customer.mobile),
  fax: str(customer.fax),
  email: str(customer.email),
  gstin: str(customer.gstin),
  active: customer.active,
  contacts: customer.contacts.map((contact) => ({ name: contact.name, mobile: str(contact.mobile), designation: str(contact.designation) })),
})

const toPayload = (form: CustomerForm): CustomerForm => form

export function CustomerList() {
  return (
    <ListPage<Customer>
      title="Customers"
      noun="customer"
      path="/customers"
      basePath="/customers"
      subject="Customer"
      deletable
      statusParam="active"
      openLabel={(row) => row.name}
      filters={{ status: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }}
      columns={[
        { key: 'name', header: 'Name', render: (row) => row.name },
        { key: 'city', header: 'City', render: (row) => row.city ?? '' },
        { key: 'gstin', header: 'GSTIN', render: (row) => row.gstin ?? '' },
        { key: 'mobile', header: 'Mobile', render: (row) => row.mobile ?? '' },
        { key: 'active', header: 'Status', render: (row) => <StatusBadge tone={row.active ? 'ok' : 'neutral'}>{row.active ? 'Active' : 'Inactive'}</StatusBadge> },
      ]}
    />
  )
}

export function CustomerForm() {
  const { id } = useParams()
  const editor = useEditor<CustomerForm, Customer>({ path: '/customers', route: '/customers', id: id && id !== 'new' ? Number(id) : undefined, empty, fromServer, toPayload })
  const { form, patch, fieldErrors } = editor

  return (
    <EditorFrame
      title={editor.isNew ? 'New customer' : (editor.doc?.name ?? 'Customer')}
      backTo="/customers"
      backLabel="Customers"
      subject="Customer"
      isNew={editor.isNew}
      loading={editor.loading}
      saving={editor.saving}
      saved={editor.saved}
      error={editor.error}
      onSave={() => void editor.save()}
    >
      <Panel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="Name" value={form.name} onChange={(name) => patch({ name })} error={fieldErrors.name} required maxLength={150} />
          <TextField label="GSTIN" value={form.gstin} onChange={(gstin) => patch({ gstin: gstin.toUpperCase() })} error={fieldErrors.gstin} maxLength={15} hint="15 characters, e.g. 33AAAAA0000A1Z5" />
          <TextField label="Address" value={form.address} onChange={(address) => patch({ address })} error={fieldErrors.address} />
          <TextField label="City" value={form.city} onChange={(city) => patch({ city })} error={fieldErrors.city} />
          <TextField label="Pincode" value={form.pincode} onChange={(pincode) => patch({ pincode })} error={fieldErrors.pincode} inputMode="numeric" maxLength={6} />
          <TextField label="Email" value={form.email} onChange={(email) => patch({ email })} error={fieldErrors.email} type="email" />
          <TextField label="Phone" value={form.phone} onChange={(phone) => patch({ phone })} error={fieldErrors.phone} type="tel" />
          <TextField label="Mobile" value={form.mobile} onChange={(mobile) => patch({ mobile })} error={fieldErrors.mobile} type="tel" />
          <TextField label="Fax" value={form.fax} onChange={(fax) => patch({ fax })} error={fieldErrors.fax} />
          <CheckField label="Active" checked={form.active} onChange={(active) => patch({ active })} />
        </div>
      </Panel>
      <Panel>
        <LinesEditor<ContactForm>
          title="Contacts"
          lines={form.contacts}
          onChange={(contacts) => patch({ contacts })}
          newLine={() => ({ name: '', mobile: '', designation: '' })}
          errorPrefix="contacts"
          fieldErrors={fieldErrors}
          minLines={0}
          addLabel="Add contact"
          columns={[
            { header: 'Name', render: (line, index, set) => <CellInput label="Contact name" value={line.name} onChange={(name) => set({ name })} error={cellError(fieldErrors, 'contacts', index, 'name')} /> },
            { header: 'Mobile', render: (line, index, set) => <CellInput label="Contact mobile" value={line.mobile} onChange={(mobile) => set({ mobile })} error={cellError(fieldErrors, 'contacts', index, 'mobile')} /> },
            { header: 'Designation', render: (line, _index, set) => <CellInput label="Designation" value={line.designation} onChange={(designation) => set({ designation })} /> },
          ]}
        />
      </Panel>
    </EditorFrame>
  )
}
