import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, Min, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isForeignKeyViolation, isUniqueViolation } from '../common/db-errors.js';
import { OptionalText } from '../common/dto.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import type { Page } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import { formatScaled, parseScaled, sum } from './decimal.js';
import {
  assertCompanyAndCustomer,
  assertLinked,
  assertLookups,
  DateField,
  DecimalField,
  DocumentListQuery,
  documentFilters,
  IdList,
  listPage,
  notFound,
  OptionalId,
  parseIds,
  Problems,
  replaceLinks,
  RequiredId,
  searchOn,
} from './shared.js';

export const DC_LINE_TYPES = ['fabric', 'yarn', 'sample'] as const;
export type DcLineType = (typeof DC_LINE_TYPES)[number];

export class DcLineDto {
  /** `fabric` and `sample` can be billed; `fabric` and `yarn` reach the tally statement. */
  @IsIn(DC_LINE_TYPES)
  lineType!: DcLineType;

  @OptionalId()
  particularsId?: number | null;

  @OptionalId()
  countId?: number | null;

  @OptionalId()
  diaId?: number | null;

  @OptionalId()
  gsmId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  rolls?: number;

  @DecimalField(3)
  weight!: string;
}

export class DcDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  customerId!: number;

  @OptionalId()
  styleId?: number | null;

  @OptionalId()
  preparedById?: number | null;

  @DateField()
  dcDate!: string;

  @OptionalText(1000)
  remarks?: string | null;

  @OptionalText(100)
  deliveredThrough?: string | null;

  @IdList()
  grnIds?: number[];

  @IdList()
  contractIds?: number[];

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => DcLineDto)
  lines!: DcLineDto[];
}

export class DcListQuery extends DocumentListQuery {
  /** `unbilled`: no live invoice lists it. `billed`: at least one does. */
  @IsOptional()
  @IsIn(['billed', 'unbilled'])
  status?: 'billed' | 'unbilled';
}

/** A challan is billed while at least one live (not cancelled) invoice lists it. Derived, never stored. */
const BILLED = `EXISTS (SELECT 1 FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id
                         WHERE il.dc_id = d.id AND i.cancelled_at IS NULL)`;

const HEADER = `
  d.id, d.number, to_char(d.dc_date, 'YYYY-MM-DD') AS "dcDate", d.fiscal_year AS "fiscalYear",
  d.company_id AS "companyId", co.name AS company, d.customer_id AS "customerId", cu.name AS customer,
  d.style_id AS "styleId", st.name AS style, d.prepared_by_id AS "preparedById", pb.name AS "preparedBy",
  d.remarks, d.delivered_through AS "deliveredThrough", d.total_rolls AS "totalRolls", d.total_weight AS "totalWeight",
  ${BILLED} AS billed`;
const FROM = `delivery_challans d JOIN companies co ON co.id = d.company_id JOIN customers cu ON cu.id = d.customer_id
  LEFT JOIN lookup_options st ON st.id = d.style_id LEFT JOIN lookup_options pb ON pb.id = d.prepared_by_id`;

@Injectable()
export class ChallansService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: DcListQuery): Promise<Page<object>> {
    const where = documentFilters('d', 'dc_date', query);
    if (query.status === 'billed') where.raw(BILLED);
    if (query.status === 'unbilled') where.raw(`NOT ${BILLED}`);
    searchOn(where, ['d.number', 'cu.name', 'd.remarks', 'd.delivered_through'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'd.dc_date DESC, d.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE d.id = $1`, [id]);
    if (!header) notFound('Delivery challan', id);
    const lines = await this.dataSource.query(
      `SELECT l.id, l.line_no AS "lineNo", l.line_type AS "lineType", l.particulars_id AS "particularsId", pa.name AS particulars,
              l.count_id AS "countId", ct.name AS count, l.dia_id AS "diaId", dia.name AS dia, l.gsm_id AS "gsmId", gsm.name AS gsm,
              l.rolls, l.weight
         FROM dc_lines l LEFT JOIN lookup_options pa ON pa.id = l.particulars_id LEFT JOIN lookup_options ct ON ct.id = l.count_id
         LEFT JOIN lookup_options dia ON dia.id = l.dia_id LEFT JOIN lookup_options gsm ON gsm.id = l.gsm_id
        WHERE l.dc_id = $1 ORDER BY l.line_no`,
      [id],
    );
    const grns = await this.dataSource.query(
      'SELECT g.id, g.number FROM dc_grns x JOIN grns g ON g.id = x.grn_id WHERE x.dc_id = $1 ORDER BY g.id',
      [id],
    );
    const contracts = await this.dataSource.query(
      'SELECT c.id, c.number FROM dc_contracts x JOIN contracts c ON c.id = x.contract_id WHERE x.dc_id = $1 ORDER BY c.id',
      [id],
    );
    const invoices = await this.dataSource.query(
      `SELECT DISTINCT i.id, i.number, (i.cancelled_at IS NOT NULL) AS cancelled
         FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id WHERE il.dc_id = $1 ORDER BY i.id`,
      [id],
    );
    return { ...header, grns, contracts, invoices, lines };
  }

  /** One line per line of the chosen GRNs (the count only); the type starts as fabric. */
  async prefill(grnIds: number[]): Promise<object> {
    if (grnIds.length === 0) return { lines: [] };
    const lines = await this.dataSource.query(
      `SELECT 'fabric' AS "lineType", l.count_id AS "countId", ct.name AS count
         FROM grn_lines l JOIN lookup_options ct ON ct.id = l.count_id
        WHERE l.grn_id = ANY($1::int[]) ORDER BY l.grn_id, l.line_no`,
      [grnIds],
    );
    return { lines };
  }

  async create(dto: DcDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      const links = await this.validate(manager, dto);
      const number = await this.numbering.allocate(manager, dto.companyId, 'dc', dto.dcDate);
      const totals = this.totals(dto);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO delivery_challans (company_id, customer_id, number, dc_date, style_id, prepared_by_id, remarks, delivered_through,
                total_rolls, total_weight, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [dto.companyId, dto.customerId, number, dto.dcDate, dto.styleId ?? null, dto.preparedById ?? null, dto.remarks ?? null,
          dto.deliveredThrough ?? null, totals.rolls, totals.weight, user.id],
      );
      await this.writeLinks(manager, newId, links);
      await this.writeLines(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: DcDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id FROM delivery_challans WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Delivery challan', id);
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        const links = await this.validate(manager, dto);
        const totals = this.totals(dto);
        await manager.query(
          `UPDATE delivery_challans SET customer_id=$2, dc_date=$3, style_id=$4, prepared_by_id=$5, remarks=$6, delivered_through=$7,
                  total_rolls=$8, total_weight=$9, updated_at=now() WHERE id=$1`,
          [id, dto.customerId, dto.dcDate, dto.styleId ?? null, dto.preparedById ?? null, dto.remarks ?? null,
            dto.deliveredThrough ?? null, totals.rolls, totals.weight],
        );
        await this.writeLinks(manager, id, links);
        await manager.query('DELETE FROM dc_lines WHERE dc_id = $1', [id]);
        await this.writeLines(manager, id, dto);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this challan into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    try {
      await this.dataSource.query('DELETE FROM delivery_challans WHERE id = $1', [id]);
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new ConflictError('IN_USE', 'This document is used by an invoice and cannot be deleted');
      throw error;
    }
  }

  private totals(dto: DcDto): { rolls: number; weight: string } {
    return {
      rolls: dto.lines.reduce((total, line) => total + (line.rolls ?? 0), 0),
      weight: formatScaled(sum(dto.lines.map((line) => parseScaled(line.weight, 3))), 3),
    };
  }

  private async validate(manager: EntityManager, dto: DcDto): Promise<{ grnIds: number[]; contractIds: number[] }> {
    const problems = new Problems();
    if (dto.lines.length === 0) problems.add('lines', 'Add at least one line');
    dto.lines.forEach((line, index) => {
      if (parseScaled(line.weight, 3) <= 0n) problems.add(`lines.${index}.weight`, 'must be greater than zero');
    });
    problems.throwIfAny();
    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    await assertLookups(manager, [
      { id: dto.styleId, kind: 'style', field: 'styleId' },
      { id: dto.preparedById, kind: 'prepared_by', field: 'preparedById' },
      ...dto.lines.flatMap((line, index) => [
        { id: line.particularsId, kind: 'particulars' as const, field: `lines.${index}.particularsId` },
        { id: line.countId, kind: 'count' as const, field: `lines.${index}.countId` },
        { id: line.diaId, kind: 'dia' as const, field: `lines.${index}.diaId` },
        { id: line.gsmId, kind: 'gsm' as const, field: `lines.${index}.gsmId` },
      ]),
    ]);
    return {
      grnIds: await assertLinked(manager, 'grns', dto.grnIds, dto.companyId, dto.customerId, 'grnIds'),
      contractIds: await assertLinked(manager, 'contracts', dto.contractIds, dto.companyId, dto.customerId, 'contractIds'),
    };
  }

  private async writeLinks(manager: EntityManager, dcId: number, links: { grnIds: number[]; contractIds: number[] }): Promise<void> {
    await replaceLinks(manager, { table: 'dc_grns', ownerColumn: 'dc_id', otherColumn: 'grn_id' }, dcId, links.grnIds);
    await replaceLinks(manager, { table: 'dc_contracts', ownerColumn: 'dc_id', otherColumn: 'contract_id' }, dcId, links.contractIds);
  }

  private async writeLines(manager: EntityManager, dcId: number, dto: DcDto): Promise<void> {
    for (const [index, line] of dto.lines.entries()) {
      await manager.query(
        `INSERT INTO dc_lines (dc_id, line_no, line_type, particulars_id, count_id, dia_id, gsm_id, rolls, weight)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [dcId, index + 1, line.lineType, line.particularsId ?? null, line.countId ?? null, line.diaId ?? null, line.gsmId ?? null,
          line.rolls ?? 0, line.weight],
      );
    }
  }
}

@ApiTags('delivery-challans')
@ApiBearerAuth(BEARER_AUTH)
@Controller('delivery-challans')
export class ChallansController {
  constructor(private readonly challans: ChallansService) {}

  @Get()
  @CheckAbility('read', 'Dc')
  @ApiOperation({ summary: 'List delivery challans, newest first. status=unbilled lists what an invoice can still pick up.' })
  list(@Query() query: DcListQuery) {
    return this.challans.list(query);
  }

  @Get('prefill')
  @CheckAbility('read', 'Dc')
  @ApiOperation({ summary: 'One line per line of the chosen GRNs (?ids=1,2)' })
  prefill(@Query('ids') ids?: string) {
    return this.challans.prefill(parseIds(ids));
  }

  @Get(':id')
  @CheckAbility('read', 'Dc')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.challans.get(id);
  }

  @Post()
  @CheckAbility('create', 'Dc')
  create(@Body() dto: DcDto, @CurrentUser() user: AuthUser) {
    return this.challans.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Dc')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: DcDto) {
    return this.challans.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Dc')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.challans.remove(id);
  }
}
