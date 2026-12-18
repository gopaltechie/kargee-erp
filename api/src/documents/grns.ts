import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, Min, ValidateNested } from 'class-validator';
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
  DocumentListQuery,
  documentFilters,
  IdList,
  listPage,
  notFound,
  OptionalDateField,
  OptionalDecimalField,
  OptionalId,
  parseIds,
  Problems,
  replaceLinks,
  RequiredId,
  DecimalField,
  searchOn,
} from './shared.js';

export class GrnLineDto {
  @RequiredId()
  countId!: number;

  @OptionalId()
  colorId?: number | null;

  @OptionalText(50)
  lotNo?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  cones?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  bags?: number | null;

  /** Gross and cone weight are informational; nothing is calculated from them. */
  @OptionalDecimalField(3)
  grossWt?: string | null;

  @OptionalDecimalField(3)
  coneWt?: string | null;

  @DecimalField(3)
  netWt!: string;

  /** The weight written on the customer's own challan. */
  @OptionalDecimalField(3)
  dcWt?: string | null;

  @OptionalDecimalField(3)
  excess?: string | null;

  @OptionalDecimalField(3)
  shortage?: string | null;
}

export class GrnDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  customerId!: number;

  @OptionalId()
  styleId?: number | null;

  @DateField()
  grnDate!: string;

  /** The customer's own challan number and date. */
  @OptionalText(50)
  partyDcNo?: string | null;

  @OptionalDateField()
  partyDcDate?: string | null;

  @OptionalText(1000)
  remarks?: string | null;

  @IdList()
  contractIds?: number[];

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => GrnLineDto)
  lines!: GrnLineDto[];
}

export class GrnListQuery extends DocumentListQuery {}

const HEADER = `
  g.id, g.number, to_char(g.grn_date, 'YYYY-MM-DD') AS "grnDate", g.fiscal_year AS "fiscalYear",
  g.company_id AS "companyId", co.name AS company, g.customer_id AS "customerId", cu.name AS customer,
  g.style_id AS "styleId", st.name AS style, g.party_dc_no AS "partyDcNo", to_char(g.party_dc_date, 'YYYY-MM-DD') AS "partyDcDate",
  g.remarks, g.total_weight AS "totalWeight"`;
const FROM = `grns g JOIN companies co ON co.id = g.company_id JOIN customers cu ON cu.id = g.customer_id
  LEFT JOIN lookup_options st ON st.id = g.style_id`;

@Injectable()
export class GrnsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: GrnListQuery): Promise<Page<object>> {
    const where = searchOn(documentFilters('g', 'grn_date', query), ['g.number', 'cu.name', 'g.party_dc_no', 'g.remarks'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'g.grn_date DESC, g.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE g.id = $1`, [id]);
    if (!header) notFound('GRN', id);
    const lines = await this.dataSource.query(
      `SELECT l.id, l.line_no AS "lineNo", l.count_id AS "countId", ct.name AS count, l.color_id AS "colorId", cl.name AS color,
              l.lot_no AS "lotNo", l.cones, l.bags, l.gross_wt AS "grossWt", l.cone_wt AS "coneWt", l.net_wt AS "netWt",
              l.dc_wt AS "dcWt", l.excess, l.shortage
         FROM grn_lines l JOIN lookup_options ct ON ct.id = l.count_id LEFT JOIN lookup_options cl ON cl.id = l.color_id
        WHERE l.grn_id = $1 ORDER BY l.line_no`,
      [id],
    );
    const contracts = await this.dataSource.query(
      'SELECT c.id, c.number FROM grn_contracts gc JOIN contracts c ON c.id = gc.contract_id WHERE gc.grn_id = $1 ORDER BY c.id',
      [id],
    );
    return { ...header, contracts, lines };
  }

  /** One line per line of the chosen contracts, count only: the receiving details are typed at the gate. */
  async prefill(contractIds: number[]): Promise<object> {
    if (contractIds.length === 0) return { lines: [] };
    const lines = await this.dataSource.query(
      `SELECT l.count_id AS "countId", ct.name AS count
         FROM contract_lines l JOIN lookup_options ct ON ct.id = l.count_id
        WHERE l.contract_id = ANY($1::int[]) ORDER BY l.contract_id, l.line_no`,
      [contractIds],
    );
    return { lines };
  }

  async create(dto: GrnDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      const contractIds = await this.validate(manager, dto);
      const number = await this.numbering.allocate(manager, dto.companyId, 'grn', dto.grnDate);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO grns (company_id, customer_id, number, grn_date, style_id, party_dc_no, party_dc_date, remarks, total_weight, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [dto.companyId, dto.customerId, number, dto.grnDate, dto.styleId ?? null, dto.partyDcNo ?? null, dto.partyDcDate ?? null,
          dto.remarks ?? null, this.totalWeight(dto), user.id],
      );
      await replaceLinks(manager, { table: 'grn_contracts', ownerColumn: 'grn_id', otherColumn: 'contract_id' }, newId, contractIds);
      await this.writeLines(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: GrnDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id FROM grns WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('GRN', id);
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        const contractIds = await this.validate(manager, dto);
        await manager.query(
          `UPDATE grns SET customer_id=$2, grn_date=$3, style_id=$4, party_dc_no=$5, party_dc_date=$6, remarks=$7,
                  total_weight=$8, updated_at=now() WHERE id=$1`,
          [id, dto.customerId, dto.grnDate, dto.styleId ?? null, dto.partyDcNo ?? null, dto.partyDcDate ?? null,
            dto.remarks ?? null, this.totalWeight(dto)],
        );
        await replaceLinks(manager, { table: 'grn_contracts', ownerColumn: 'grn_id', otherColumn: 'contract_id' }, id, contractIds);
        await manager.query('DELETE FROM grn_lines WHERE grn_id = $1', [id]);
        await this.writeLines(manager, id, dto);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this GRN into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    try {
      await this.dataSource.query('DELETE FROM grns WHERE id = $1', [id]);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new ConflictError('IN_USE', 'This document is used by a delivery challan and cannot be deleted');
      }
      throw error;
    }
  }

  private totalWeight(dto: GrnDto): string {
    return formatScaled(sum(dto.lines.map((line) => parseScaled(line.netWt, 3))), 3);
  }

  private async validate(manager: EntityManager, dto: GrnDto): Promise<number[]> {
    const problems = new Problems();
    if (dto.lines.length === 0) problems.add('lines', 'Add at least one line');
    dto.lines.forEach((line, index) => {
      if (parseScaled(line.netWt, 3) <= 0n) problems.add(`lines.${index}.netWt`, 'must be greater than zero');
      const excess = line.excess != null && parseScaled(line.excess, 3) > 0n;
      const shortage = line.shortage != null && parseScaled(line.shortage, 3) > 0n;
      if (excess && shortage) problems.add(`lines.${index}.shortage`, 'a line cannot have both excess and shortage');
    });
    problems.throwIfAny();
    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    await assertLookups(manager, [
      { id: dto.styleId, kind: 'style', field: 'styleId' },
      ...dto.lines.flatMap((line, index) => [
        { id: line.countId, kind: 'count' as const, field: `lines.${index}.countId` },
        { id: line.colorId, kind: 'color' as const, field: `lines.${index}.colorId` },
      ]),
    ]);
    return assertLinked(manager, 'contracts', dto.contractIds, dto.companyId, dto.customerId, 'contractIds');
  }

  private async writeLines(manager: EntityManager, grnId: number, dto: GrnDto): Promise<void> {
    for (const [index, line] of dto.lines.entries()) {
      await manager.query(
        `INSERT INTO grn_lines (grn_id, line_no, count_id, color_id, lot_no, cones, bags, gross_wt, cone_wt, net_wt, dc_wt, excess, shortage)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [grnId, index + 1, line.countId, line.colorId ?? null, line.lotNo ?? null, line.cones ?? null, line.bags ?? null,
          line.grossWt ?? null, line.coneWt ?? null, line.netWt, line.dcWt ?? null, line.excess ?? null, line.shortage ?? null],
      );
    }
  }
}

@ApiTags('grns')
@ApiBearerAuth(BEARER_AUTH)
@Controller('grns')
export class GrnsController {
  constructor(private readonly grns: GrnsService) {}

  @Get()
  @CheckAbility('read', 'Grn')
  @ApiOperation({ summary: 'List goods received notes, newest first' })
  list(@Query() query: GrnListQuery) {
    return this.grns.list(query);
  }

  @Get('prefill')
  @CheckAbility('read', 'Grn')
  @ApiOperation({ summary: 'One line per line of the chosen contracts (?ids=1,2), count only' })
  prefill(@Query('ids') ids?: string) {
    return this.grns.prefill(parseIds(ids));
  }

  @Get(':id')
  @CheckAbility('read', 'Grn')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.grns.get(id);
  }

  @Post()
  @CheckAbility('create', 'Grn')
  create(@Body() dto: GrnDto, @CurrentUser() user: AuthUser) {
    return this.grns.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Grn')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: GrnDto) {
    return this.grns.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Grn')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.grns.remove(id);
  }
}
