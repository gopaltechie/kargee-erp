import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isForeignKeyViolation, isUniqueViolation } from '../common/db-errors.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import type { Page } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import { parseScaled } from './decimal.js';
import {
  assertCompanyAndCustomer,
  assertLinked,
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
  searchOn,
} from './shared.js';
import {
  assertStyledLookups,
  checkStyledLines,
  STYLED_LINE_SELECT,
  StyledLineDto,
  storedWeightAndRate,
  styledLineJoins,
  totalStyledWeight,
} from './styled-lines.js';

export class ContractLineDto extends StyledLineDto {
  /** The agreed rate. The screen starts it equal to the quoted rate. */
  @OptionalDecimalField(2)
  finalRate?: string | null;
}

export class ContractDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  customerId!: number;

  @OptionalId()
  machineId?: number | null;

  /** Drives the contract's fiscal year and number. */
  @DateField()
  supplyDate!: string;

  @OptionalDateField()
  startDate?: string | null;

  @OptionalDateField()
  endDate?: string | null;

  /** The quantity agreed in the contract, typed by the user (not computed). */
  @OptionalDecimalField(3)
  weight?: string | null;

  @IdList()
  quoteIds?: number[];

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ContractLineDto)
  lines!: ContractLineDto[];
}

export class ContractListQuery extends DocumentListQuery {}

const HEADER = `
  c.id, c.number, to_char(c.supply_date, 'YYYY-MM-DD') AS "supplyDate", c.fiscal_year AS "fiscalYear",
  c.company_id AS "companyId", co.name AS company, c.customer_id AS "customerId", cu.name AS customer,
  c.machine_id AS "machineId", m.name AS machine,
  to_char(c.start_date, 'YYYY-MM-DD') AS "startDate", to_char(c.end_date, 'YYYY-MM-DD') AS "endDate",
  c.weight, c.total_weight AS "totalWeight"`;
const FROM = `contracts c JOIN companies co ON co.id = c.company_id JOIN customers cu ON cu.id = c.customer_id
  LEFT JOIN machines m ON m.id = c.machine_id`;

@Injectable()
export class ContractsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: ContractListQuery): Promise<Page<object>> {
    const where = searchOn(documentFilters('c', 'supply_date', query), ['c.number', 'cu.name', 'm.name'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'c.supply_date DESC, c.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE c.id = $1`, [id]);
    if (!header) notFound('Contract', id);
    const lines = await this.dataSource.query(
      `SELECT ${STYLED_LINE_SELECT}, l.final_rate AS "finalRate" FROM ${styledLineJoins('contract_lines')} WHERE l.contract_id = $1 ORDER BY l.line_no`,
      [id],
    );
    const quotes = await this.dataSource.query(
      'SELECT q.id, q.number FROM contract_quotes cq JOIN quotes q ON q.id = cq.quote_id WHERE cq.contract_id = $1 ORDER BY q.id',
      [id],
    );
    return { ...header, quotes, lines };
  }

  /** The lines of the chosen quotes, sample flag included, as a starting point for a new contract. */
  async prefill(quoteIds: number[]): Promise<object> {
    if (quoteIds.length === 0) return { lines: [] };
    const lines = await this.dataSource.query(
      `SELECT ${STYLED_LINE_SELECT}, l.rate AS "finalRate"
         FROM ${styledLineJoins('quote_lines')} JOIN quotes q ON q.id = l.quote_id
        WHERE l.quote_id = ANY($1::int[]) ORDER BY q.id, l.line_no`,
      [quoteIds],
    );
    return { lines: lines.map(({ id: _id, lineNo: _lineNo, ...rest }: Record<string, unknown>) => rest) };
  }

  async create(dto: ContractDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      const quoteIds = await this.validate(manager, dto);
      const number = await this.numbering.allocate(manager, dto.companyId, 'contract', dto.supplyDate);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO contracts (company_id, customer_id, machine_id, number, supply_date, start_date, end_date, weight, total_weight, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [dto.companyId, dto.customerId, dto.machineId ?? null, number, dto.supplyDate, dto.startDate ?? null, dto.endDate ?? null,
          dto.weight ?? null, totalStyledWeight(dto.lines), user.id],
      );
      await replaceLinks(manager, { table: 'contract_quotes', ownerColumn: 'contract_id', otherColumn: 'quote_id' }, newId, quoteIds);
      await this.writeLines(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: ContractDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id FROM contracts WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Contract', id);
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        const quoteIds = await this.validate(manager, dto);
        await manager.query(
          `UPDATE contracts SET customer_id=$2, machine_id=$3, supply_date=$4, start_date=$5, end_date=$6, weight=$7,
                  total_weight=$8, updated_at=now() WHERE id=$1`,
          [id, dto.customerId, dto.machineId ?? null, dto.supplyDate, dto.startDate ?? null, dto.endDate ?? null,
            dto.weight ?? null, totalStyledWeight(dto.lines)],
        );
        await replaceLinks(manager, { table: 'contract_quotes', ownerColumn: 'contract_id', otherColumn: 'quote_id' }, id, quoteIds);
        await manager.query('DELETE FROM contract_lines WHERE contract_id = $1', [id]);
        await this.writeLines(manager, id, dto);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this contract into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    const [grn] = await this.dataSource.query('SELECT 1 FROM grn_contracts WHERE contract_id = $1 LIMIT 1', [id]);
    if (grn) throw new ConflictError('IN_USE', 'This document is used by a GRN and cannot be deleted');
    const [dc] = await this.dataSource.query('SELECT 1 FROM dc_contracts WHERE contract_id = $1 LIMIT 1', [id]);
    if (dc) throw new ConflictError('IN_USE', 'This document is used by a delivery challan and cannot be deleted');
    try {
      await this.dataSource.query('DELETE FROM contracts WHERE id = $1', [id]);
    } catch (error) {
      if (isForeignKeyViolation(error)) throw new ConflictError('IN_USE', 'This document is used by another document and cannot be deleted');
      throw error;
    }
  }

  /** Returns the de-duplicated quote ids after checking everything. */
  private async validate(manager: EntityManager, dto: ContractDto): Promise<number[]> {
    const problems = new Problems();
    checkStyledLines(dto.lines, problems);
    if (dto.startDate && dto.endDate && dto.endDate < dto.startDate) problems.add('endDate', 'must not be before the start date');
    if (dto.weight != null && parseScaled(dto.weight, 3) < 0n) problems.add('weight', 'must not be negative');
    problems.throwIfAny();
    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    await assertStyledLookups(manager, dto.lines);
    const quoteIds = await assertLinked(manager, 'quotes', dto.quoteIds, dto.companyId, dto.customerId, 'quoteIds');
    if (dto.machineId != null) {
      const [machine] = await manager.query('SELECT 1 FROM machines WHERE id = $1', [dto.machineId]);
      if (!machine) throw new RuleViolationError('MACHINE_NOT_FOUND', 'Machine does not exist', [{ field: 'machineId', message: 'does not exist' }]);
    }
    return quoteIds;
  }

  private async writeLines(manager: EntityManager, contractId: number, dto: ContractDto): Promise<void> {
    for (const [index, line] of dto.lines.entries()) {
      const { weight, rate } = storedWeightAndRate(line);
      await manager.query(
        `INSERT INTO contract_lines (contract_id, line_no, style_id, count_id, dia_id, gsm_id, is_sample, weight, rate, final_rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [contractId, index + 1, line.styleId, line.countId ?? null, line.diaId ?? null, line.gsmId ?? null, line.isSample ?? false,
          weight, rate, line.isSample ? null : (line.finalRate ?? null)],
      );
    }
  }
}

@ApiTags('contracts')
@ApiBearerAuth(BEARER_AUTH)
@Controller('contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get()
  @CheckAbility('read', 'Contract')
  @ApiOperation({ summary: 'List contracts, newest supply date first' })
  list(@Query() query: ContractListQuery) {
    return this.contracts.list(query);
  }

  @Get('prefill')
  @CheckAbility('read', 'Contract')
  @ApiOperation({ summary: 'Lines of the chosen quotes (?ids=1,2) to start a contract from' })
  prefill(@Query('ids') ids?: string) {
    return this.contracts.prefill(parseIds(ids));
  }

  @Get(':id')
  @CheckAbility('read', 'Contract')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.contracts.get(id);
  }

  @Post()
  @CheckAbility('create', 'Contract')
  create(@Body() dto: ContractDto, @CurrentUser() user: AuthUser) {
    return this.contracts.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Contract')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: ContractDto) {
    return this.contracts.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Contract')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.contracts.remove(id);
  }
}
