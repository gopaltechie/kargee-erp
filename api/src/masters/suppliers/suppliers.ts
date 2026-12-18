import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsOptional, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../../app.constants.js';
import { CheckAbility } from '../../auth/auth.decorators.js';
import { deleteUnlessReferenced, isUniqueViolation } from '../../common/db-errors.js';
import {
  GSTIN_PATTERN,
  IFSC_PATTERN,
  OptionalPattern,
  OptionalText,
  PAN_PATTERN,
  PHONE_PATTERN,
  PINCODE_PATTERN,
  RequiredText,
} from '../../common/dto.js';
import { ConflictError, NotFoundError } from '../../common/errors/domain-error.js';
import { likePattern, offsetOf, type Page, PageQuery, pageOf } from '../../common/pagination.js';

export class SupplierBankAccountDto {
  @OptionalText(150)
  accountName?: string | null;

  @OptionalText(50)
  accountNo?: string | null;

  @OptionalText(50)
  accountType?: string | null;

  @OptionalText(150)
  bankName?: string | null;

  @OptionalText(100)
  branch?: string | null;

  @OptionalPattern(IFSC_PATTERN, 'must look like AAAA0XXXXXX', 11)
  ifscCode?: string | null;
}

export class SupplierDto {
  @RequiredText(150)
  name!: string;

  @OptionalText(100)
  contactPerson?: string | null;

  @OptionalText(500)
  address?: string | null;

  @OptionalText(100)
  city?: string | null;

  @OptionalPattern(PINCODE_PATTERN, 'must be 6 digits', 6)
  pincode?: string | null;

  @OptionalText(100)
  state?: string | null;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  phone?: string | null;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  mobile?: string | null;

  @OptionalText(150)
  @IsOptional()
  @IsEmail()
  email?: string | null;

  @OptionalPattern(GSTIN_PATTERN, 'must be a valid 15-character GSTIN', 15)
  gstin?: string | null;

  @OptionalPattern(PAN_PATTERN, 'must look like AAAAA9999A', 10)
  pan?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SupplierBankAccountDto)
  bankAccounts: SupplierBankAccountDto[] = [];
}

export class SupplierResponse extends SupplierDto {
  id!: number;
}

const SELECT = `
  SELECT s.id, s.name, s.contact_person AS "contactPerson", s.address, s.city, s.pincode, s.state, s.phone, s.mobile,
         s.email, s.gstin, s.pan, s.active,
         COALESCE(json_agg(json_build_object('id', b.id, 'accountName', b.account_name, 'accountNo', b.account_no,
           'accountType', b.account_type, 'bankName', b.bank_name, 'branch', b.branch, 'ifscCode', b.ifsc_code) ORDER BY b.id)
           FILTER (WHERE b.id IS NOT NULL), '[]') AS "bankAccounts"
    FROM suppliers s LEFT JOIN supplier_bank_accounts b ON b.supplier_id = s.id`;

@Injectable()
export class SuppliersService {
  constructor(private readonly dataSource: DataSource) {}

  async list(query: PageQuery): Promise<Page<SupplierResponse>> {
    const where = query.q ? `WHERE s.name ILIKE $1 ESCAPE '\\' OR s.city ILIKE $1 ESCAPE '\\' OR s.gstin ILIKE $1 ESCAPE '\\'` : '';
    const params = query.q ? [likePattern(query.q)] : [];
    const [{ count }] = await this.dataSource.query(`SELECT count(*)::int AS count FROM suppliers s ${where}`, params);
    const items = await this.dataSource.query(
      `${SELECT} ${where} GROUP BY s.id ORDER BY lower(s.name) LIMIT ${query.pageSize} OFFSET ${offsetOf(query)}`,
      params,
    );
    return pageOf(items, count, query);
  }

  async get(id: number): Promise<SupplierResponse> {
    const [row] = await this.dataSource.query(`${SELECT} WHERE s.id = $1 GROUP BY s.id`, [id]);
    if (!row) throw new NotFoundError('SUPPLIER_NOT_FOUND', `Supplier ${id} not found`);
    return row;
  }

  async create(dto: SupplierDto): Promise<SupplierResponse> {
    const id = await this.dataSource.transaction(async (manager) => {
      const [{ id: newId }] = await this.write(() =>
        manager.query(
          `INSERT INTO suppliers (name, contact_person, address, city, pincode, state, phone, mobile, email, gstin, pan, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
          this.values(dto),
        ),
      );
      await this.replaceBankAccounts(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: SupplierDto): Promise<SupplierResponse> {
    await this.dataSource.transaction(async (manager) => {
      const rows = await this.write(() =>
        manager.query(
          `UPDATE suppliers SET name=$2, contact_person=$3, address=$4, city=$5, pincode=$6, state=$7, phone=$8, mobile=$9,
                  email=$10, gstin=$11, pan=$12, active=$13, updated_at=now() WHERE id=$1 RETURNING id`,
          [id, ...this.values(dto)],
        ),
      );
      if (rows.length === 0) throw new NotFoundError('SUPPLIER_NOT_FOUND', `Supplier ${id} not found`);
      await this.replaceBankAccounts(manager, id, dto);
    });
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await deleteUnlessReferenced(() => this.dataSource.query('DELETE FROM suppliers WHERE id = $1', [id]), 'supplier');
  }

  private values(dto: SupplierDto): unknown[] {
    const optional = [dto.contactPerson, dto.address, dto.city, dto.pincode, dto.state, dto.phone, dto.mobile, dto.email,
      dto.gstin, dto.pan].map((value) => value ?? null);
    return [dto.name, ...optional, dto.active ?? true];
  }

  private async replaceBankAccounts(manager: EntityManager, supplierId: number, dto: SupplierDto): Promise<void> {
    await manager.query('DELETE FROM supplier_bank_accounts WHERE supplier_id = $1', [supplierId]);
    for (const account of dto.bankAccounts) {
      await manager.query(
        `INSERT INTO supplier_bank_accounts (supplier_id, account_name, account_no, account_type, bank_name, branch, ifsc_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [supplierId, account.accountName ?? null, account.accountNo ?? null, account.accountType ?? null,
          account.bankName ?? null, account.branch ?? null, account.ifscCode ?? null],
      );
    }
  }

  private async write<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('SUPPLIER_NAME_TAKEN', 'A supplier with this name already exists');
      throw error;
    }
  }
}

@ApiTags('suppliers')
@ApiBearerAuth(BEARER_AUTH)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @CheckAbility('read', 'Supplier')
  @ApiOperation({ summary: 'List suppliers' })
  list(@Query() query: PageQuery) {
    return this.suppliers.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Supplier')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.suppliers.get(id);
  }

  @Post()
  @CheckAbility('create', 'Supplier')
  create(@Body() dto: SupplierDto) {
    return this.suppliers.create(dto);
  }

  @Put(':id')
  @CheckAbility('update', 'Supplier')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: SupplierDto) {
    return this.suppliers.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Supplier')
  @ApiResponse({ status: 409, description: 'Used in purchase orders and cannot be deleted' })
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.suppliers.remove(id);
  }
}
