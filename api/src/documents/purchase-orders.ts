import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isUniqueViolation } from '../common/db-errors.js';
import { OptionalText, RequiredText } from '../common/dto.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import { type Page, PageQuery } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import { parseScaled } from './decimal.js';
import { calculateOrder } from './invoice-calc.js';
import {
  assertLookups,
  DateField,
  DecimalField,
  listPage,
  notFound,
  OptionalDateField,
  OptionalId,
  Problems,
  RequiredId,
  searchOn,
  Where,
} from './shared.js';

export class PoLineDto {
  @RequiredText(1000)
  description!: string;

  @OptionalId()
  hsnId?: number | null;

  @DecimalField(3)
  weight!: string;

  @DecimalField(2)
  rate!: string;

  @IsIn(['Kgs', 'Pcs'])
  per!: 'Kgs' | 'Pcs';
}

export class PoDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  supplierId!: number;

  @DateField()
  poDate!: string;

  @OptionalText(1000)
  deliveryDetails?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one line' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PoLineDto)
  lines!: PoLineDto[];
}

export class PoListQuery extends PageQuery {
  @OptionalId()
  companyId?: number;

  @OptionalId()
  supplierId?: number;

  @OptionalDateField()
  from?: string;

  @OptionalDateField()
  to?: string;
}

const HEADER = `
  p.id, p.number, to_char(p.po_date, 'YYYY-MM-DD') AS "poDate", p.fiscal_year AS "fiscalYear",
  p.company_id AS "companyId", co.name AS company, p.supplier_id AS "supplierId", s.name AS supplier,
  p.delivery_details AS "deliveryDetails", p.total_weight AS "totalWeight", p.total_amount AS "totalAmount"`;
const FROM = 'purchase_orders p JOIN companies co ON co.id = p.company_id JOIN suppliers s ON s.id = p.supplier_id';

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: PoListQuery): Promise<Page<object>> {
    const where = new Where()
      .add('p.company_id = ?', query.companyId)
      .add('p.supplier_id = ?', query.supplierId)
      .add('p.po_date >= ?', query.from)
      .add('p.po_date <= ?', query.to);
    searchOn(where, ['p.number', 's.name'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'p.po_date DESC, p.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE p.id = $1`, [id]);
    if (!header) notFound('Purchase order', id);
    const lines = await this.dataSource.query(
      `SELECT l.id, l.line_no AS "lineNo", l.description, l.hsn_id AS "hsnId", h.name AS hsn, l.weight, l.rate, l.per, l.amount
         FROM purchase_order_lines l LEFT JOIN lookup_options h ON h.id = l.hsn_id WHERE l.po_id = $1 ORDER BY l.line_no`,
      [id],
    );
    return { ...header, lines };
  }

  async create(dto: PoDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      await this.validate(manager, dto);
      const figures = calculateOrder(dto.lines);
      const number = await this.numbering.allocate(manager, dto.companyId, 'po', dto.poDate);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO purchase_orders (company_id, supplier_id, number, po_date, delivery_details, total_weight, total_amount, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [dto.companyId, dto.supplierId, number, dto.poDate, dto.deliveryDetails ?? null, figures.totalWeight, figures.totalAmount, user.id],
      );
      await this.writeLines(manager, newId, dto, figures.lineAmounts);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: PoDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id FROM purchase_orders WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Purchase order', id);
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        await this.validate(manager, dto);
        const figures = calculateOrder(dto.lines);
        await manager.query(
          `UPDATE purchase_orders SET supplier_id=$2, po_date=$3, delivery_details=$4, total_weight=$5, total_amount=$6, updated_at=now() WHERE id=$1`,
          [id, dto.supplierId, dto.poDate, dto.deliveryDetails ?? null, figures.totalWeight, figures.totalAmount],
        );
        await manager.query('DELETE FROM purchase_order_lines WHERE po_id = $1', [id]);
        await this.writeLines(manager, id, dto, figures.lineAmounts);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this order into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await this.dataSource.query('DELETE FROM purchase_orders WHERE id = $1', [id]);
  }

  private async validate(manager: EntityManager, dto: PoDto): Promise<void> {
    const problems = new Problems();
    dto.lines.forEach((line, index) => {
      if (parseScaled(line.weight, 3) <= 0n) problems.add(`lines.${index}.weight`, 'must be greater than zero');
    });
    problems.throwIfAny();
    const [company] = await manager.query('SELECT 1 FROM companies WHERE id = $1', [dto.companyId]);
    if (!company) throw new RuleViolationError('COMPANY_NOT_FOUND', 'Company does not exist', [{ field: 'companyId', message: 'does not exist' }]);
    const [supplier] = await manager.query('SELECT 1 FROM suppliers WHERE id = $1', [dto.supplierId]);
    if (!supplier) throw new RuleViolationError('SUPPLIER_NOT_FOUND', 'Supplier does not exist', [{ field: 'supplierId', message: 'does not exist' }]);
    await assertLookups(manager, dto.lines.map((line, index) => ({ id: line.hsnId, kind: 'hsn' as const, field: `lines.${index}.hsnId` })));
  }

  private async writeLines(manager: EntityManager, poId: number, dto: PoDto, amounts: string[]): Promise<void> {
    for (const [index, line] of dto.lines.entries()) {
      await manager.query(
        `INSERT INTO purchase_order_lines (po_id, line_no, description, hsn_id, weight, rate, per, amount) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [poId, index + 1, line.description, line.hsnId ?? null, line.weight, line.rate, line.per, amounts[index]],
      );
    }
  }
}

@ApiTags('purchase-orders')
@ApiBearerAuth(BEARER_AUTH)
@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  @Get()
  @CheckAbility('read', 'Po')
  @ApiOperation({ summary: 'List purchase orders, newest first' })
  list(@Query() query: PoListQuery) {
    return this.orders.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Po')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.orders.get(id);
  }

  @Post()
  @CheckAbility('create', 'Po')
  create(@Body() dto: PoDto, @CurrentUser() user: AuthUser) {
    return this.orders.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Po')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: PoDto) {
    return this.orders.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Po')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.orders.remove(id);
  }
}
