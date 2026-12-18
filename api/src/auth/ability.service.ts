import { createMongoAbility, type MongoAbility, type RawRuleOf } from '@casl/ability';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export type AppAbility = MongoAbility<[string, string]>;
export type AppRule = RawRuleOf<AppAbility>;

interface PermissionRow {
  action: string;
  subject: string;
  conditions: Record<string, unknown> | null;
  fields: string[] | null;
  inverted: boolean;
}

/** Replaces `${user.id}` placeholders inside rule conditions with the signed-in user's values. */
export function interpolateConditions(value: unknown, user: { id: number }): unknown {
  if (typeof value === 'string') {
    return value === '${user.id}' ? user.id : value.replaceAll('${user.id}', String(user.id));
  }
  if (Array.isArray(value)) return value.map((item) => interpolateConditions(item, user));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, interpolateConditions(item, user)]));
  }
  return value;
}

/**
 * Builds a user's CASL ability from the permission rows in the database. Rules are cached per user and the
 * cache is cleared whenever roles, permissions or role assignments change. Default is deny.
 */
@Injectable()
export class AbilityService {
  private readonly cache = new Map<number, AppRule[]>();

  constructor(private readonly dataSource: DataSource) {}

  async rulesForUser(userId: number): Promise<AppRule[]> {
    const cached = this.cache.get(userId);
    if (cached) return cached;

    const rows: PermissionRow[] = await this.dataSource.query(
      `SELECT DISTINCT p.action, p.subject, p.conditions, p.fields, p.inverted
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role_id = ur.role_id
         JOIN permissions p ON p.id = rp.permission_id
        WHERE ur.user_id = $1
        ORDER BY p.inverted ASC, p.subject, p.action`,
      [userId],
    );
    const rules = rows.map<AppRule>((row) => ({
      action: row.action,
      subject: row.subject,
      ...(row.conditions ? { conditions: interpolateConditions(row.conditions, { id: userId }) as Record<string, unknown> } : {}),
      ...(row.fields ? { fields: row.fields } : {}),
      ...(row.inverted ? { inverted: true } : {}),
    }));
    this.cache.set(userId, rules);
    return rules;
  }

  async abilityForUser(userId: number): Promise<AppAbility> {
    return createMongoAbility<[string, string]>(await this.rulesForUser(userId));
  }

  /** Call after any change to a role, its permissions or a user's roles. */
  invalidate(userId?: number): void {
    if (userId === undefined) this.cache.clear();
    else this.cache.delete(userId);
  }
}
