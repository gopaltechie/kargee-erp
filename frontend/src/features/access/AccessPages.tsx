import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Can, useCan } from '../../auth/auth-context'
import { api, ApiError } from '../../lib/api'
import { ConfirmDialog } from '../../ui/ConfirmDialog'
import { CheckField, TextField } from '../../ui/Field'
import { ListPage } from '../../ui/ListPage'
import { ErrorNotice, Notice } from '../../ui/Notice'

interface RoleRef {
  id: number
  name: string
}

interface UserRow {
  id: number
  username: string
  name: string
  isActive: boolean
  roles: RoleRef[]
}

interface Role {
  id: number
  name: string
  description: string
  isSystem: boolean
  permissionIds: number[]
}

interface Permission {
  id: number
  action: string
  subject: string
}

const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: ({ signal }) => api.get<Role[]>('/roles', undefined, signal) })
const fieldsOf = (error: unknown): Record<string, string> => (error instanceof ApiError ? error.fieldMessages : {})

export function UserList() {
  return (
    <ListPage<UserRow>
      title="Users"
      noun="user"
      path="/users"
      basePath="/users"
      subject="User"
      openLabel={(row) => row.username}
      columns={[
        { key: 'username', header: 'Username', render: (row) => row.username },
        { key: 'name', header: 'Name', render: (row) => row.name },
        { key: 'roles', header: 'Roles', render: (row) => row.roles.map((role) => role.name).join(', ') },
        { key: 'active', header: 'Status', render: (row) => <span className={`badge ${row.isActive ? 'ok' : 'danger'}`}>{row.isActive ? 'Active' : 'Disabled'}</span> },
      ]}
    />
  )
}

function RolePicker({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void }) {
  const roles = useRoles()
  return (
    <fieldset className="card" style={{ margin: 0 }}>
      <legend style={{ fontWeight: 700, padding: '0 0.25rem' }}>Roles</legend>
      {roles.data?.map((role) => (
        <div key={role.id}>
          <CheckField label={role.name} checked={selected.includes(role.id)} onChange={(checked) => onChange(checked ? [...selected, role.id] : selected.filter((id) => id !== role.id))} />
          {role.description ? <span className="muted"> {role.description}</span> : null}
        </div>
      ))}
    </fieldset>
  )
}

export function UserFormPage() {
  const { id: param } = useParams()
  const id = param && param !== 'new' ? Number(param) : undefined
  const loaded = useQuery({ queryKey: ['record', '/users', id], queryFn: ({ signal }) => api.get<UserRow>(`/users/${id}`, undefined, signal), enabled: id !== undefined })
  if (id !== undefined && !loaded.data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <p className="empty" role="status">Loading…</p>
  return <UserEditor key={id ?? 'new'} id={id} initial={loaded.data} />
}

function UserEditor({ id, initial }: { id: number | undefined; initial: UserRow | undefined }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const can = useCan()
  const [username, setUsername] = useState(initial?.username ?? '')
  const [name, setName] = useState(initial?.name ?? '')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [isActive, setIsActive] = useState(initial?.isActive ?? true)
  const [roleIds, setRoleIds] = useState<number[]>(initial?.roles.map((role) => role.id) ?? [])
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = () => client.invalidateQueries({ queryKey: ['page', '/users'] })

  const save = useMutation({
    mutationFn: async () => {
      if (id === undefined) return api.post<UserRow>('/users', { username, name, password, roleIds })
      await api.patch(`/users/${id}`, { name, isActive })
      return api.put<UserRow>(`/users/${id}/roles`, { roleIds })
    },
    onSuccess: async (user) => {
      await refresh()
      await client.invalidateQueries({ queryKey: ['record', '/users', user.id] })
      if (id === undefined) navigate(`/users/${user.id}`, { replace: true })
      else setNotice('Saved.')
    },
  })
  const reset = useMutation({
    mutationFn: () => api.post(`/users/${id}/password`, { password: newPassword }),
    onSuccess: () => { setNewPassword(''); setNotice('Password changed. The user is signed out everywhere.') },
  })

  const errors = fieldsOf(save.error)
  const resetErrors = fieldsOf(reset.error)
  const allowed = can(id === undefined ? 'create' : 'update', 'User')

  return (
    <form onSubmit={(event) => { event.preventDefault(); setNotice(null); if (allowed) save.mutate() }} noValidate>
      <div className="page-head">
        <div>
          <Link to="/users"><ArrowLeft size={16} aria-hidden="true" /> Users</Link>
          <h1>{id === undefined ? 'New user' : (initial?.username ?? 'User')}</h1>
        </div>
        <div className="actions">
          {allowed ? <button type="submit" className="btn primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button> : null}
        </div>
      </div>
      {notice ? <Notice>{notice}</Notice> : null}
      <ErrorNotice error={save.error} />
      <fieldset disabled={!allowed} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div className="card">
          <div className="form-grid">
            <TextField label="Username" value={username} onChange={setUsername} error={errors.username} required readOnly={id !== undefined} autoComplete="off" hint={id === undefined ? 'Letters, digits, dot, dash and underscore' : undefined} />
            <TextField label="Name" value={name} onChange={setName} error={errors.name} required />
            {id === undefined ? <TextField label="Initial password" value={password} onChange={setPassword} error={errors.password} type="password" required autoComplete="new-password" /> : <CheckField label="Account is active" checked={isActive} onChange={setIsActive} />}
          </div>
        </div>
        <RolePicker selected={roleIds} onChange={setRoleIds} />
      </fieldset>
      {id !== undefined ? (
        <Can I="update" a="User">
          <div className="card">
            <h2>Reset password</h2>
            <div className="form-grid">
              <TextField label="New password" value={newPassword} onChange={setNewPassword} error={resetErrors.password} type="password" autoComplete="new-password" />
              <div className="field">
                <span className="label">&nbsp;</span>
                <button type="button" className="btn" disabled={reset.isPending || !newPassword} onClick={() => { setNotice(null); reset.mutate() }}>Set password</button>
              </div>
            </div>
            <ErrorNotice error={reset.error} />
          </div>
        </Can>
      ) : null}
    </form>
  )
}

export function RoleList() {
  const roles = useRoles()
  const client = useQueryClient()
  const [pending, setPending] = useState<Role | null>(null)
  const remove = useMutation({
    mutationFn: (roleId: number) => api.delete(`/roles/${roleId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['roles'] }),
    onSettled: () => setPending(null),
  })
  const can = useCan()
  return (
    <>
      <div className="page-head">
        <h1>Roles</h1>
        <div className="actions">
          <Can I="create" a="Role"><Link className="btn primary" to="/roles/new">New role</Link></Can>
        </div>
      </div>
      <ErrorNotice error={roles.error ?? remove.error} />
      <div className="table-wrap">
        <table className="stack">
          <caption className="sr-only">Roles</caption>
          <thead><tr><th scope="col">Name</th><th scope="col">Description</th><th scope="col" className="num">Permissions</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {roles.data?.map((role) => (
              <tr key={role.id}>
                <td data-label="Name">{role.name} {role.isSystem ? <span className="badge">System</span> : null}</td>
                <td data-label="Description">{role.description}</td>
                <td data-label="Permissions" className="num">{role.permissionIds.length}</td>
                <td data-label="">
                  <span className="row-actions">
                    <Link className="btn small" to={`/roles/${role.id}`}>Open</Link>
                    {!role.isSystem && can('delete', 'Role') ? <button type="button" className="btn small danger" onClick={() => setPending(role)}>Delete</button> : null}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {roles.isPending ? <p className="empty" role="status">Loading…</p> : null}
      </div>
      <ConfirmDialog open={pending !== null} title="Delete role?" message={pending ? `${pending.name} will be deleted. A role that users still hold cannot be deleted.` : ''} confirmLabel="Delete" danger busy={remove.isPending} onCancel={() => setPending(null)} onConfirm={() => pending && remove.mutate(pending.id)} />
    </>
  )
}

export function RoleFormPage() {
  const { id: param } = useParams()
  const id = param && param !== 'new' ? Number(param) : undefined
  const roles = useRoles()
  const role = roles.data?.find((candidate) => candidate.id === id)
  if (id !== undefined && !role) return roles.error ? <ErrorNotice error={roles.error} /> : roles.isPending ? <p className="empty" role="status">Loading…</p> : <Notice kind="error">Role not found.</Notice>
  return <RoleEditor key={id ?? 'new'} id={id} role={role} />
}

function RoleEditor({ id, role }: { id: number | undefined; role: Role | undefined }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const can = useCan()
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [permissionIds, setPermissionIds] = useState<number[]>(role?.permissionIds ?? [])
  const [notice, setNotice] = useState<string | null>(null)

  const permissions = useQuery({ queryKey: ['permissions'], queryFn: ({ signal }) => api.get<Permission[]>('/permissions', undefined, signal) })

  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>()
    for (const permission of permissions.data ?? []) map.set(permission.subject, [...(map.get(permission.subject) ?? []), permission])
    return [...map.entries()]
  }, [permissions.data])

  const save = useMutation({
    mutationFn: async () => {
      if (id === undefined) return api.post<Role>('/roles', { name, description, permissionIds })
      await api.patch(`/roles/${id}`, { name, description })
      return api.put<Role>(`/roles/${id}/permissions`, { permissionIds })
    },
    onSuccess: async (saved) => {
      await client.invalidateQueries({ queryKey: ['roles'] })
      if (id === undefined) navigate(`/roles/${saved.id}`, { replace: true })
      else setNotice('Saved. People signed in with this role pick up the change on their next request.')
    },
  })

  const errors = fieldsOf(save.error)
  const allowed = can(id === undefined ? 'create' : 'update', 'Role') && !(role?.isSystem ?? false)
  const toggle = (permissionId: number, on: boolean) => setPermissionIds(on ? [...permissionIds, permissionId] : permissionIds.filter((item) => item !== permissionId))

  return (
    <form onSubmit={(event) => { event.preventDefault(); setNotice(null); if (allowed) save.mutate() }} noValidate>
      <div className="page-head">
        <div>
          <Link to="/roles"><ArrowLeft size={16} aria-hidden="true" /> Roles</Link>
          <h1>{id === undefined ? 'New role' : (role?.name ?? 'Role')}</h1>
        </div>
        <div className="actions">{allowed ? <button type="submit" className="btn primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button> : null}</div>
      </div>
      {role?.isSystem ? <Notice kind="warn">This is a built-in role and cannot be changed.</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      <ErrorNotice error={save.error} />
      <fieldset disabled={!allowed} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div className="card">
          <div className="form-grid">
            <TextField label="Name" value={name} onChange={setName} error={errors.name} required />
            <TextField label="Description" value={description} onChange={setDescription} error={errors.description} />
          </div>
        </div>
        <div className="card">
          <h2>Permissions</h2>
          <p className="muted">You can only give a role permissions you hold yourself.</p>
          <div className="tiles" style={{ marginTop: '0.75rem' }}>
            {grouped.map(([subject, items]) => (
              <fieldset key={subject} style={{ border: '1px solid var(--border)', borderRadius: '0.5rem' }}>
                <legend style={{ fontWeight: 700 }}>{subject}</legend>
                {items.map((permission) => (
                  <div key={permission.id}>
                    <CheckField label={permission.action} checked={permissionIds.includes(permission.id)} onChange={(checked) => toggle(permission.id, checked)} />
                  </div>
                ))}
              </fieldset>
            ))}
          </div>
        </div>
      </fieldset>
    </form>
  )
}
