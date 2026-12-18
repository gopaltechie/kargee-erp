import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';
import type { EntityManager } from 'typeorm';
import { NotFoundError, RuleViolationError, ValidationFailedError, type FieldError } from '../common/errors/domain-error.js';
import { likePattern, offsetOf, type Page, PageQuery, pageOf } from '../common/pagination.js';
import type { LookupKind } from '../masters/lookups/lookups.js';
import { parseScaled } from './decimal.js';

// ------------------------------------------------------------------ decimal and date fields

/** Numbers arrive as text or JSON numbers. Commas are ignored; an empty box means "not given". */
const toDecimalText = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : value;
  if (typeof value !== 'string') return value;
  const cleaned = value.replace(/,/g, '').trim();
  return cleaned === '' ? null : cleaned;
};

/** Required decimal with at most `places` decimal places and at most 11 digits before the point. */
export function DecimalField(places: 2 | 3) {
  const pattern = new RegExp(`^\\d{1,11}(\\.\\d{1,${places}})?$`);
  return applyDecorators(
    Transform(toDecimalText),
    IsString({ message: 'must be a number' }),
    Matches(pattern, { message: `must be a non-negative number with at most ${places} decimal places` }),
  );
}

export function OptionalDecimalField(places: 2 | 3) {
  return applyDecorators(IsOptional(), DecimalField(places));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD`. The browser shows DD-MMM-YYYY but always sends this. */
export function DateField() {
  return applyDecorators(Matches(ISO_DATE, { message: 'must be a date as YYYY-MM-DD' }), IsDateString({ strict: true }));
}

export function OptionalDateField() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => (value === '' ? null : value)),
    IsOptional(),
    DateField(),
  );
}

/** Optional id of a dropdown option or of another record. */
export function OptionalId() {
  return applyDecorators(IsOptional(), Type(() => Number), IsInt(), Min(1));
}

export function RequiredId() {
  return applyDecorators(Type(() => Number), IsInt(), Min(1));
}

export function IdList() {
  return applyDecorators(IsOptional(), Type(() => Number), IsInt({ each: true }), Min(1, { each: true }));
}

// ------------------------------------------------------------------ list queries

export class DocumentListQuery extends PageQuery {
  @OptionalId()
  companyId?: number;

  @OptionalId()
  customerId?: number;

  @OptionalDateField()
  from?: string;

  @OptionalDateField()
  to?: string;
}

/** Builds a parameterised WHERE clause without ever putting user text in the SQL. */
export class Where {
  readonly params: unknown[] = [];
  private readonly conditions: string[] = [];

  /** `sql` uses `?` where the value goes: `where.add('d.customer_id = ?', 5)`. Skips an undefined value. */
  add(sql: string, value: unknown): this {
    if (value === undefined || value === null || value === '') return this;
    this.params.push(value);
    this.conditions.push(sql.replace('?', `$${this.params.length}`));
    return this;
  }

  /** Raw condition with no value. */
  raw(sql: string): this {
    this.conditions.push(sql);
    return this;
  }

  get sql(): string {
    return this.conditions.length > 0 ? `WHERE ${this.conditions.join(' AND ')}` : '';
  }
}

/** Runs a count and a page query for a list screen. `select`, `from` and `order` are constants of the calling service. */
export async function listPage<T>(
  manager: EntityManager,
  parts: { select: string; from: string; order: string },
  where: Where,
  query: Pick<PageQuery, 'page' | 'pageSize'>,
): Promise<Page<T>> {
  const [{ count }] = await manager.query(`SELECT count(*)::int AS count FROM ${parts.from} ${where.sql}`, where.params);
  const items: T[] = await manager.query(
    `SELECT ${parts.select} FROM ${parts.from} ${where.sql} ORDER BY ${parts.order} LIMIT ${query.pageSize} OFFSET ${offsetOf(query)}`,
    where.params,
  );
  return pageOf(items, count, query);
}

/** Adds the filters every document list shares. `alias` is the document table's alias. */
export function documentFilters(alias: string, dateColumn: string, query: DocumentListQuery): Where {
  return new Where()
    .add(`${alias}.company_id = ?`, query.companyId)
    .add(`${alias}.customer_id = ?`, query.customerId)
    .add(`${alias}.${dateColumn} >= ?`, query.from)
    .add(`${alias}.${dateColumn} <= ?`, query.to);
}

/** Adds a text search across the given SQL expressions, matched literally and ignoring case. */
export function searchOn(where: Where, expressions: string[], q: string | undefined): Where {
  if (!q) return where;
  where.params.push(likePattern(q));
  const placeholder = `$${where.params.length}`;
  return where.raw(`(${expressions.map((expression) => `${expression} ILIKE ${placeholder} ESCAPE '\\'`).join(' OR ')})`);
}

// ------------------------------------------------------------------ validation helpers

/** Collects per-field and per-line messages ("lines.1.weight") and throws them together. */
export class Problems {
  private readonly errors: FieldError[] = [];

  add(field: string, message: string): void {
    this.errors.push({ field, message });
  }

  get any(): boolean {
    return this.errors.length > 0;
  }

  throwIfAny(): void {
    if (this.errors.length > 0) throw new ValidationFailedError(this.errors);
  }
}

export const isPositive = (text: string, places: number): boolean => parseScaled(text, places) > 0n;

/** Checks that every given id is an option of the stated kind, so a style id cannot be passed where a count belongs. */
export async function assertLookups(
  manager: EntityManager,
  entries: Array<{ id: number | null | undefined; kind: LookupKind; field: string }>,
): Promise<void> {
  const wanted = entries.filter((entry): entry is { id: number; kind: LookupKind; field: string } => entry.id != null);
  if (wanted.length === 0) return;
  const rows: Array<{ id: number; kind: string }> = await manager.query('SELECT id, kind FROM lookup_options WHERE id = ANY($1::int[])', [
    [...new Set(wanted.map((entry) => entry.id))],
  ]);
  const kindOf = new Map(rows.map((row) => [row.id, row.kind]));
  const problems = new Problems();
  for (const entry of wanted) {
    if (kindOf.get(entry.id) !== entry.kind) problems.add(entry.field, `is not a valid ${entry.kind.replace('_', ' ')} option`);
  }
  problems.throwIfAny();
}

export async function assertCompanyAndCustomer(manager: EntityManager, companyId: number, customerId: number): Promise<void> {
  const [company] = await manager.query('SELECT 1 FROM companies WHERE id = $1', [companyId]);
  if (!company) throw new RuleViolationError('COMPANY_NOT_FOUND', 'Company does not exist', [{ field: 'companyId', message: 'does not exist' }]);
  const [customer] = await manager.query('SELECT 1 FROM customers WHERE id = $1', [customerId]);
  if (!customer) throw new RuleViolationError('CUSTOMER_NOT_FOUND', 'Customer does not exist', [{ field: 'customerId', message: 'does not exist' }]);
}

/** Linked earlier documents must exist and belong to the same company and customer. Returns the ids de-duplicated. */
export async function assertLinked(
  manager: EntityManager,
  table: 'quotes' | 'contracts' | 'grns' | 'delivery_challans',
  ids: number[] | undefined,
  companyId: number,
  customerId: number,
  field: string,
): Promise<number[]> {
  const unique = [...new Set(ids ?? [])];
  if (unique.length === 0) return unique;
  // `table` is one of the four literals above, never user input.
  const rows: Array<{ id: number }> = await manager.query(
    `SELECT id FROM ${table} WHERE id = ANY($1::int[]) AND company_id = $2 AND customer_id = $3`,
    [unique, companyId, customerId],
  );
  if (rows.length !== unique.length) {
    throw new RuleViolationError('LINKED_DOCUMENT_INVALID', 'A selected document does not belong to this company and customer', [
      { field, message: 'must belong to the same company and customer' },
    ]);
  }
  return unique;
}

export async function replaceLinks(
  manager: EntityManager,
  link: { table: string; ownerColumn: string; otherColumn: string },
  ownerId: number,
  otherIds: number[],
): Promise<void> {
  // table and column names are constants supplied by the calling service.
  await manager.query(`DELETE FROM ${link.table} WHERE ${link.ownerColumn} = $1`, [ownerId]);
  for (const otherId of otherIds) {
    await manager.query(`INSERT INTO ${link.table} (${link.ownerColumn}, ${link.otherColumn}) VALUES ($1, $2)`, [ownerId, otherId]);
  }
}

/** Date text that is a real calendar date (2026-02-30 passes the regex, not this). */
export function isRealDate(text: string): boolean {
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

export function notFound(label: string, id: number): never {
  throw new NotFoundError(`${label.toUpperCase().replace(/ /g, '_')}_NOT_FOUND`, `${label} ${id} not found`);
}

export const lineNo = (index: number): number => index + 1;

/** `?ids=3,5` into `[3, 5]`; anything that is not a positive whole number is dropped. At most 50. */
export function parseIds(text: string | undefined): number[] {
  if (!text) return [];
  return [...new Set(text.split(',').map((part) => Number(part.trim())))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 50);
}
