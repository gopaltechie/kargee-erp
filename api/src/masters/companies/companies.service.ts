import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { deleteUnlessReferenced, isUniqueViolation } from '../../common/db-errors.js';
import { ConflictError, NotFoundError } from '../../common/errors/domain-error.js';
import { likePattern, offsetOf, type Page, type PageQuery, pageOf } from '../../common/pagination.js';
import type { CompanyDto, CompanyResponse } from './companies.dto.js';

const COLUMNS = `id, name, address, state, phone, mobile, fax, email, gstin, pan,
  cst_no AS "cstNo", tin_no AS "tinNo", account_name AS "accountName", bank_name AS "bankName",
  account_no AS "accountNo", ifsc_code AS "ifscCode"`;

@Injectable()
export class CompaniesService {
  constructor(private readonly dataSource: DataSource) {}

  async list(query: PageQuery): Promise<Page<CompanyResponse>> {
    const where = query.q ? `WHERE name ILIKE $1 ESCAPE '\\' OR gstin ILIKE $1 ESCAPE '\\'` : '';
    const params = query.q ? [likePattern(query.q)] : [];
    const [{ count }] = await this.dataSource.query(`SELECT count(*)::int AS count FROM companies ${where}`, params);
    const items = await this.dataSource.query(
      `SELECT ${COLUMNS} FROM companies ${where} ORDER BY lower(name) LIMIT ${query.pageSize} OFFSET ${offsetOf(query)}`,
      params,
    );
    return pageOf(items, count, query);
  }

  async get(id: number): Promise<CompanyResponse> {
    const [row] = await this.dataSource.query(`SELECT ${COLUMNS} FROM companies WHERE id = $1`, [id]);
    if (!row) throw new NotFoundError('COMPANY_NOT_FOUND', `Company ${id} not found`);
    return row;
  }

  async create(dto: CompanyDto): Promise<CompanyResponse> {
    const [{ id }] = await this.write(() =>
      this.dataSource.query(
        `INSERT INTO companies (name, address, state, phone, mobile, fax, email, gstin, pan, cst_no, tin_no, account_name, bank_name, account_no, ifsc_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        this.values(dto),
      ),
    );
    return this.get(id);
  }

  async update(id: number, dto: CompanyDto): Promise<CompanyResponse> {
    const rows = await this.write(() =>
      this.dataSource.query(
        `UPDATE companies SET name=$2, address=$3, state=$4, phone=$5, mobile=$6, fax=$7, email=$8, gstin=$9, pan=$10,
                cst_no=$11, tin_no=$12, account_name=$13, bank_name=$14, account_no=$15, ifsc_code=$16, updated_at=now()
          WHERE id=$1 RETURNING id`,
        [id, ...this.values(dto)],
      ),
    );
    if (rows.length === 0) throw new NotFoundError('COMPANY_NOT_FOUND', `Company ${id} not found`);
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await deleteUnlessReferenced(() => this.dataSource.query('DELETE FROM companies WHERE id = $1', [id]), 'company');
  }

  private values(dto: CompanyDto): unknown[] {
    return [dto.name, dto.address, dto.state, dto.phone, dto.mobile, dto.fax, dto.email, dto.gstin, dto.pan, dto.cstNo,
      dto.tinNo, dto.accountName, dto.bankName, dto.accountNo, dto.ifscCode].map((value) => value ?? null);
  }

  private async write<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('COMPANY_NAME_TAKEN', 'A company with this name already exists');
      throw error;
    }
  }
}
