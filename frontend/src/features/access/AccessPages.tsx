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
import { Button } from '@/components/ui/button'
import { Panel } from '@/ui/Panel'
import { Group } from '@/ui/Group'
import { StatusBadge } from '@/ui/StatusBadge'
import { DataTable } from '@/ui/DataTable'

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
        { key: 'active', header: 'Status', render: (row) => <StatusBadge tone={row.isActive ? 'ok' : 'danger'}>{row.isActive ? 'Active' : 'Disabled'}</StatusBadge> },
      ]}
    />
  )
}

function RolePicker({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void }) {
  const roles = useRoles()
  return (
    <Group legend="Roles" className="mt-4 bg-card p-4">
      {roles.data?.map((role) => (
        <div key={role.id}>
          <CheckField label={role.name} checked={selected.includes(role.id)} onChange={(checked) => onChange(checked ? [...selected, role.id] : selected.filter((id) => id !== role.id))} />
          {role.description ? <span className="text-muted-foreground"> {role.description}</span> : null}
        </div>
      ))}
    </Group>
  )
}

export function UserFormPage() {
  const { id: param } = useParams()
  const id = param && param !== 'new' ? Number(param) : undefined
  const loaded = useQuery({ queryKey: ['record', '/users', id], queryFn: ({ signal }) => api.get<UserRow>(`/users/${id}`, undefined, signal), enabled: id !== undefined })
  if (id !== undefined && !loaded.data) return loaded.error ? <ErrorNotice error={loaded.error} /> : <p className="p-8 text-center text-muted-foreground" role="status">Loading…</p>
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/users"><ArrowLeft size={16} aria-hidden="true" /> Users</Link>
          <h1>{id === undefined ? 'New user' : (initial?.username ?? 'User')}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {allowed ? <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button> : null}
        </div>
      </div>
      {notice ? <Notice>{notice}</Notice> : null}
      <ErrorNotice error={save.error} />
      <fieldset disabled={!allowed} className="m-0 min-w-0 border-0 p-0">
        <Panel>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label="Username" value={username} onChange={setUsername} error={errors.username} required readOnly={id !== undefined} autoComplete="off" hint={id === undefined ? 'Letters, digits, dot, dash and underscore' : undefined} />
            <TextField label="Name" value={name} onChange={setName} error={errors.name} required />
            {id === undefined ? <TextField label="Initial password" value={password} onChange={setPassword} error={errors.password} type="password" required autoComplete="new-password" /> : <CheckField label="Account is active" checked={isActive} onChange={setIsActive} />}
          </div>
        </Panel>
        <RolePicker selected={roleIds} onChange={setRoleIds} />
      </fieldset>
      {id !== undefined ? (
        <Can I="update" a="User">
          <Panel>
            <h2>Reset password</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField label="New password" value={newPassword} onChange={setNewPassword} error={resetErrors.password} type="password" autoComplete="new-password" />
              <div className="flex flex-col justify-end">
                <Button variant="outline" type="button" disabled={reset.isPending || !newPassword} onClick={() => { setNotice(null); reset.mutate() }}>Set password</Button>
              </div>
            </div>
            <ErrorNotice error={reset.error} />
          </Panel>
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1>Roles</h1>
        <div className="flex flex-wrap gap-2">
          <Can I="create" a="Role"><Button asChild><Link to="/roles/new">New role</Link></Button></Can>
        </div>
      </div>
      <ErrorNotice error={roles.error ?? remove.error} />
      <DataTable
        caption="Roles"
        loading={roles.isPending}
        rows={roles.data ?? []}
        rowKey={(role) => role.id}
        columns={[
          { key: 'name', header: 'Name', render: (role) => <>{role.name} {role.isSystem ? <StatusBadge>System</StatusBadge> : null}</> },
          { key: 'description', header: 'Description', render: (role) => role.description },
          { key: 'permissions', header: 'Permissions', numeric: true, render: (role) => role.permissionIds.length },
          {
            key: 'actions',
            header: '',
            render: (role) => (
              <span className="flex justify-end gap-1">
                <Button asChild variant="outline" size="sm"><Link to={`/roles/${role.id}`}>Open</Link></Button>
                {!role.isSystem && can('delete', 'Role') ? <Button variant="destructive" size="sm" type="button" onClick={() => setPending(role)}>Delete</Button> : null}
              </span>
            ),
          },
        ]}
      />
      <ConfirmDialog open={pending !== null} title="Delete role?" message={pending ? `${pending.name} will be deleted. A role that users still hold cannot be deleted.` : ''} confirmLabel="Delete" danger busy={remove.isPending} onCancel={() => setPending(null)} onConfirm={() => pending && remove.mutate(pending.id)} />
    </>
  )
}

export function RoleFormPage() {
  const { id: param } = useParams()
  const id = param && param !== 'new' ? Number(param) : undefined
  const roles = useRoles()
  const role = roles.data?.find((candidate) => candidate.id === id)
  if (id !== undefined && !role) return roles.error ? <ErrorNotice error={roles.error} /> : roles.isPending ? <p className="p-8 text-center text-muted-foreground" role="status">Loading…</p> : <Notice kind="error">Role not found.</Notice>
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/roles"><ArrowLeft size={16} aria-hidden="true" /> Roles</Link>
          <h1>{id === undefined ? 'New role' : (role?.name ?? 'Role')}</h1>
        </div>
        <div className="flex flex-wrap gap-2">{allowed ? <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button> : null}</div>
      </div>
      {role?.isSystem ? <Notice kind="warn">This is a built-in role and cannot be changed.</Notice> : null}
      {notice ? <Notice>{notice}</Notice> : null}
      <ErrorNotice error={save.error} />
      <fieldset disabled={!allowed} className="m-0 min-w-0 border-0 p-0">
        <Panel>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label="Name" value={name} onChange={setName} error={errors.name} required />
            <TextField label="Description" value={description} onChange={setDescription} error={errors.description} />
          </div>
        </Panel>
        <Panel>
          <h2>Permissions</h2>
          <p className="text-muted-foreground">You can only give a role permissions you hold yourself.</p>
          <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
            {grouped.map(([subject, items]) => (
              <Group key={subject} legend={subject}>
                {items.map((permission) => (
                  <div key={permission.id}>
                    <CheckField label={permission.action} checked={permissionIds.includes(permission.id)} onChange={(checked) => toggle(permission.id, checked)} />
                  </div>
                ))}
              </Group>
            ))}
          </div>
        </Panel>
      </fieldset>
    </form>
  )
}
