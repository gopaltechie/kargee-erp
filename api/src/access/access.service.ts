import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { AbilityService, type AppAbility } from '../auth/ability.service.js';
import { AuthService } from '../auth/auth.service.js';
import { PasswordService } from '../auth/password.service.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RuleViolationError,
} from '../common/errors/domain-error.js';
import { likePattern, offsetOf, type Page, type PageQuery, pageOf } from '../common/pagination.js';
import type { CreateRoleDto, CreateUserDto, PermissionResponse, RoleResponse, UpdateRoleDto, UpdateUserDto, UserResponse } from './access.dto.js';

interface UserRow {
  id: number;
  username: string;
  name: string;
  is_active: boolean;
  roles: Array<{ id: number; name: string }>;
}

const USER_SELECT = `
  SELECT u.id, u.username, u.name, u.is_active,
         COALESCE(json_agg(json_build_object('id', r.id, 'name', r.name) ORDER BY r.name) FILTER (WHERE r.id IS NOT NULL), '[]') AS roles
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id`;

const toUser = (row: UserRow): UserResponse => ({
  id: row.id,
  username: row.username,
  name: row.name,
  isActive: row.is_active,
  roles: row.roles,
});

@Injectable()
export class AccessService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly passwords: PasswordService,
    private readonly abilities: AbilityService,
    private readonly auth: AuthService,
  ) {}

  // ---------------------------------------------------------------- users

  async listUsers(query: PageQuery): Promise<Page<UserResponse>> {
    const where = query.q ? `WHERE u.username ILIKE $1 ESCAPE '\\' OR u.name ILIKE $1 ESCAPE '\\'` : '';
    const params = query.q ? [likePattern(query.q)] : [];
    const [{ count }] = await this.dataSource.query(`SELECT count(*)::int AS count FROM users u ${where}`, params);
    const rows: UserRow[] = await this.dataSource.query(
      `${USER_SELECT} ${where} GROUP BY u.id ORDER BY lower(u.username) LIMIT ${query.pageSize} OFFSET ${offsetOf(query)}`,
      params,
    );
    return pageOf(rows.map(toUser), count, query);
  }

  async getUser(id: number): Promise<UserResponse> {
    const [row]: UserRow[] = await this.dataSource.query(`${USER_SELECT} WHERE u.id = $1 GROUP BY u.id`, [id]);
    if (!row) throw new NotFoundError('USER_NOT_FOUND', `User ${id} not found`);
    return toUser(row);
  }

  async createUser(dto: CreateUserDto, actor: AppAbility): Promise<UserResponse> {
    const passwordHash = await this.passwords.hash(dto.password);
    const id = await this.dataSource.transaction(async (manager) => {
      await this.assertRolesGrantable(manager, dto.roleIds, actor);
      const taken = await manager.query('SELECT 1 FROM users WHERE lower(username) = lower($1)', [dto.username]);
      if (taken.length > 0) throw new ConflictError('USERNAME_TAKEN', `User name "${dto.username}" is already in use`);
      const [{ id: newId }] = await manager.query(
        'INSERT INTO users (username, name, password_hash) VALUES ($1, $2, $3) RETURNING id',
        [dto.username, dto.name, passwordHash],
      );
      await this.replaceUserRoles(manager, newId, dto.roleIds);
      return newId as number;
    });
    return this.getUser(id);
  }

  async updateUser(id: number, dto: UpdateUserDto, actorId: number): Promise<UserResponse> {
    await this.dataSource.transaction(async (manager) => {
      await this.requireUser(manager, id);
      if (dto.isActive === false) {
        if (id === actorId) throw new RuleViolationError('CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account');
        await this.assertAdministratorRemains(manager, id);
      }
      await manager.query(
        `UPDATE users SET name = COALESCE($2, name), is_active = COALESCE($3, is_active), updated_at = now() WHERE id = $1`,
        [id, dto.name ?? null, dto.isActive ?? null],
      );
      if (dto.isActive === false) await this.auth.revokeAllSessions(manager, id);
    });
    this.abilities.invalidate(id);
    return this.getUser(id);
  }

  async setUserRoles(id: number, roleIds: number[], actor: AppAbility): Promise<UserResponse> {
    await this.dataSource.transaction(async (manager) => {
      await this.requireUser(manager, id);
      await this.assertRolesGrantable(manager, roleIds, actor);
      // Checked before the change: dropping the administrator role from the last administrator is refused.
      if (!(await this.hasAdministratorRoleInSet(manager, roleIds))) await this.assertAdministratorRemains(manager, id);
      await this.replaceUserRoles(manager, id, roleIds);
    });
    this.abilities.invalidate(id);
    return this.getUser(id);
  }

  async resetPassword(id: number, password: string): Promise<void> {
    const passwordHash = await this.passwords.hash(password);
    await this.dataSource.transaction(async (manager) => {
      await this.requireUser(manager, id);
      await manager.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [id, passwordHash]);
      await this.auth.revokeAllSessions(manager, id);
    });
  }

  // ---------------------------------------------------------------- roles

  async listRoles(): Promise<RoleResponse[]> {
    const rows = await this.dataSource.query(
      `SELECT r.id, r.name, r.description, r.is_system,
              COALESCE(array_agg(rp.permission_id ORDER BY rp.permission_id) FILTER (WHERE rp.permission_id IS NOT NULL), '{}') AS permission_ids
         FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id
        GROUP BY r.id ORDER BY lower(r.name)`,
    );
    return rows.map(toRole);
  }

  async getRole(id: number): Promise<RoleResponse> {
    const roles = await this.listRoles();
    const role = roles.find((candidate) => candidate.id === id);
    if (!role) throw new NotFoundError('ROLE_NOT_FOUND', `Role ${id} not found`);
    return role;
  }

  async createRole(dto: CreateRoleDto, actor: AppAbility): Promise<RoleResponse> {
    const id = await this.dataSource.transaction(async (manager) => {
      await this.assertNameFree(manager, dto.name);
      await this.assertPermissionsGrantable(manager, dto.permissionIds, actor);
      const [{ id: newId }] = await manager.query(
        'INSERT INTO roles (name, description) VALUES ($1, $2) RETURNING id',
        [dto.name, dto.description ?? ''],
      );
      await this.replaceRolePermissions(manager, newId, dto.permissionIds);
      return newId as number;
    });
    return this.getRole(id);
  }

  async updateRole(id: number, dto: UpdateRoleDto): Promise<RoleResponse> {
    await this.dataSource.transaction(async (manager) => {
      const role = await this.requireEditableRole(manager, id);
      if (dto.name && dto.name.toLowerCase() !== (role.name as string).toLowerCase()) await this.assertNameFree(manager, dto.name);
      await manager.query('UPDATE roles SET name = COALESCE($2, name), description = COALESCE($3, description) WHERE id = $1', [
        id,
        dto.name ?? null,
        dto.description ?? null,
      ]);
    });
    return this.getRole(id);
  }

  async setRolePermissions(id: number, permissionIds: number[], actor: AppAbility): Promise<RoleResponse> {
    await this.dataSource.transaction(async (manager) => {
      await this.requireEditableRole(manager, id);
      await this.assertPermissionsGrantable(manager, permissionIds, actor);
      await this.replaceRolePermissions(manager, id, permissionIds);
    });
    this.abilities.invalidate();
    return this.getRole(id);
  }

  async deleteRole(id: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.requireEditableRole(manager, id);
      const [{ count }] = await manager.query('SELECT count(*)::int AS count FROM user_roles WHERE role_id = $1', [id]);
      if (count > 0) throw new ConflictError('ROLE_IN_USE', `Role is assigned to ${count} user(s); remove it from them first`);
      await manager.query('DELETE FROM roles WHERE id = $1', [id]);
    });
    this.abilities.invalidate();
  }

  async listPermissions(): Promise<PermissionResponse[]> {
    return this.dataSource.query(
      `SELECT id, action, subject FROM permissions
        WHERE conditions IS NULL AND fields IS NULL AND NOT inverted AND NOT (action = 'manage' AND subject = 'all')
        ORDER BY subject, action`,
    );
  }

  // ---------------------------------------------------------------- guards

  /** A role may only contain permissions the person editing it already holds. */
  private async assertPermissionsGrantable(manager: EntityManager, permissionIds: number[], actor: AppAbility): Promise<void> {
    if (permissionIds.length === 0) return;
    const rows: Array<{ id: number; action: string; subject: string }> = await manager.query(
      'SELECT id, action, subject FROM permissions WHERE id = ANY($1::int[])',
      [permissionIds],
    );
    if (rows.length !== new Set(permissionIds).size) {
      throw new RuleViolationError('UNKNOWN_PERMISSION', 'One or more permissions do not exist');
    }
    for (const row of rows) {
      if (row.action === 'manage' && row.subject === 'all') {
        throw new ForbiddenError('SUPER_ROLE_RESERVED', 'The manage-everything permission belongs to the Administrator role only');
      }
      if (!actor.can(row.action, row.subject)) {
        throw new ForbiddenError('CANNOT_GRANT', `You cannot grant "${row.action} ${row.subject}" because you do not hold it`);
      }
    }
  }

  private async assertRolesGrantable(manager: EntityManager, roleIds: number[], actor: AppAbility): Promise<void> {
    if (roleIds.length === 0) return;
    const roles = await manager.query('SELECT id FROM roles WHERE id = ANY($1::int[])', [roleIds]);
    if (roles.length !== new Set(roleIds).size) throw new RuleViolationError('UNKNOWN_ROLE', 'One or more roles do not exist');

    const rows: Array<{ action: string; subject: string }> = await manager.query(
      `SELECT DISTINCT p.action, p.subject FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ANY($1::int[])`,
      [roleIds],
    );
    for (const row of rows) {
      if (!actor.can(row.action, row.subject)) {
        throw new ForbiddenError('CANNOT_GRANT', `You cannot assign a role that includes "${row.action} ${row.subject}" because you do not hold it`);
      }
    }
  }

  private async hasAdministratorRoleInSet(manager: EntityManager, roleIds: number[]): Promise<boolean> {
    if (roleIds.length === 0) return false;
    const rows = await manager.query(
      `SELECT 1 FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ANY($1::int[]) AND p.action = 'manage' AND p.subject = 'all' LIMIT 1`,
      [roleIds],
    );
    return rows.length > 0;
  }

  /** At least one other active user must keep the manage-everything role. */
  private async assertAdministratorRemains(manager: EntityManager, changingUserId: number): Promise<void> {
    const rows = await manager.query(
      `SELECT 1 FROM users u
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN role_permissions rp ON rp.role_id = ur.role_id
         JOIN permissions p ON p.id = rp.permission_id
        WHERE u.is_active AND u.id <> $1 AND p.action = 'manage' AND p.subject = 'all' LIMIT 1`,
      [changingUserId],
    );
    if (rows.length === 0) {
      const target = await manager.query(
        `SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id JOIN permissions p ON p.id = rp.permission_id
          WHERE ur.user_id = $1 AND p.action = 'manage' AND p.subject = 'all' LIMIT 1`,
        [changingUserId],
      );
      // Only a problem when the user being changed is currently an administrator.
      if (target.length > 0) throw new RuleViolationError('LAST_ADMINISTRATOR', 'At least one active administrator must remain');
    }
  }

  private async replaceUserRoles(manager: EntityManager, userId: number, roleIds: number[]): Promise<void> {
    await manager.query('DELETE FROM user_roles WHERE user_id = $1', [userId]);
    if (roleIds.length > 0) {
      await manager.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, unnest($2::int[])', [userId, roleIds]);
    }
  }

  private async replaceRolePermissions(manager: EntityManager, roleId: number, permissionIds: number[]): Promise<void> {
    await manager.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
    if (permissionIds.length > 0) {
      await manager.query('INSERT INTO role_permissions (role_id, permission_id) SELECT $1, unnest($2::int[])', [roleId, permissionIds]);
    }
  }

  private async requireUser(manager: EntityManager, id: number): Promise<void> {
    const rows = await manager.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (rows.length === 0) throw new NotFoundError('USER_NOT_FOUND', `User ${id} not found`);
  }

  private async requireEditableRole(manager: EntityManager, id: number): Promise<{ name: string }> {
    const [role] = await manager.query('SELECT name, is_system FROM roles WHERE id = $1 FOR UPDATE', [id]);
    if (!role) throw new NotFoundError('ROLE_NOT_FOUND', `Role ${id} not found`);
    if (role.is_system) throw new RuleViolationError('SYSTEM_ROLE', 'Built-in roles cannot be changed or deleted');
    return role;
  }

  private async assertNameFree(manager: EntityManager, name: string): Promise<void> {
    const rows = await manager.query('SELECT 1 FROM roles WHERE lower(name) = lower($1)', [name]);
    if (rows.length > 0) throw new ConflictError('ROLE_NAME_TAKEN', `Role "${name}" already exists`);
  }
}

function toRole(row: { id: number; name: string; description: string; is_system: boolean; permission_ids: number[] }): RoleResponse {
  return { id: row.id, name: row.name, description: row.description, isSystem: row.is_system, permissionIds: row.permission_ids };
}
