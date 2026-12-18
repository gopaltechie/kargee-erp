import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { deleteUnlessReferenced, isUniqueViolation } from '../../common/db-errors.js';
import { ConflictError, NotFoundError } from '../../common/errors/domain-error.js';
import { likePattern, offsetOf, type Page, pageOf } from '../../common/pagination.js';
import type { CustomerDto, CustomerListQuery, CustomerResponse } from './customers.dto.js';

const SELECT = `
  SELECT c.id, c.name, c.address, c.city, c.pincode, c.phone, c.mobile, c.fax, c.email, c.gstin, c.active,
         COALESCE(json_agg(json_build_object('id', k.id, 'name', k.name, 'mobile', k.mobile, 'designation', k.designation) ORDER BY k.id)
                  FILTER (WHERE k.id IS NOT NULL), '[]') AS contacts
    FROM customers c LEFT JOIN customer_contacts k ON k.customer_id = c.id`;

@Injectable()
export class CustomersService {
  constructor(private readonly dataSource: DataSource) {}

  async list(query: CustomerListQuery): Promise<Page<CustomerResponse>> {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (query.q) {
      params.push(likePattern(query.q));
      conditions.push(`(c.name ILIKE $${params.length} ESCAPE '\\' OR c.city ILIKE $${params.length} ESCAPE '\\' OR c.gstin ILIKE $${params.length} ESCAPE '\\')`);
    }
    if (query.active) {
      params.push(query.active === 'true');
      conditions.push(`c.active = $${params.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [{ count }] = await this.dataSource.query(`SELECT count(*)::int AS count FROM customers c ${where}`, params);
    const items = await this.dataSource.query(
      `${SELECT} ${where} GROUP BY c.id ORDER BY lower(c.name) LIMIT ${query.pageSize} OFFSET ${offsetOf(query)}`,
      params,
    );
    return pageOf(items, count, query);
  }

  async get(id: number): Promise<CustomerResponse> {
    const [row] = await this.dataSource.query(`${SELECT} WHERE c.id = $1 GROUP BY c.id`, [id]);
    if (!row) throw new NotFoundError('CUSTOMER_NOT_FOUND', `Customer ${id} not found`);
    return row;
  }

  async create(dto: CustomerDto): Promise<CustomerResponse> {
    const id = await this.dataSource.transaction(async (manager) => {
      const [{ id: newId }] = await this.write(() =>
        manager.query(
          `INSERT INTO customers (name, address, city, pincode, phone, mobile, fax, email, gstin, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
          this.values(dto),
        ),
      );
      await this.replaceContacts(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: CustomerDto): Promise<CustomerResponse> {
    await this.dataSource.transaction(async (manager) => {
      const rows = await this.write(() =>
        manager.query(
          `UPDATE customers SET name=$2, address=$3, city=$4, pincode=$5, phone=$6, mobile=$7, fax=$8, email=$9, gstin=$10,
                  active=$11, updated_at=now() WHERE id=$1 RETURNING id`,
          [id, ...this.values(dto)],
        ),
      );
      if (rows.length === 0) throw new NotFoundError('CUSTOMER_NOT_FOUND', `Customer ${id} not found`);
      await this.replaceContacts(manager, id, dto);
    });
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await deleteUnlessReferenced(() => this.dataSource.query('DELETE FROM customers WHERE id = $1', [id]), 'customer');
  }

  private values(dto: CustomerDto): unknown[] {
    return [dto.name, dto.address ?? null, dto.city ?? null, dto.pincode ?? null, dto.phone ?? null, dto.mobile ?? null,
      dto.fax ?? null, dto.email ?? null, dto.gstin ?? null, dto.active ?? true];
  }

  private async replaceContacts(manager: EntityManager, customerId: number, dto: CustomerDto): Promise<void> {
    await manager.query('DELETE FROM customer_contacts WHERE customer_id = $1', [customerId]);
    for (const contact of dto.contacts) {
      await manager.query('INSERT INTO customer_contacts (customer_id, name, mobile, designation) VALUES ($1,$2,$3,$4)', [
        customerId,
        contact.name,
        contact.mobile ?? null,
        contact.designation ?? null,
      ]);
    }
  }

  private async write<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('CUSTOMER_NAME_TAKEN', 'A customer with this name already exists');
      throw error;
    }
  }
}
