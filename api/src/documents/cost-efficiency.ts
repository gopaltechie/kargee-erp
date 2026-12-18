import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isUniqueViolation } from '../common/db-errors.js';
import { OptionalPattern, OptionalText } from '../common/dto.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import type { Page } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import { parseScaled } from './decimal.js';
import {
  assertCompanyAndCustomer,
  DateField,
  DocumentListQuery,
  documentFilters,
  listPage,
  notFound,
  OptionalDecimalField,
  OptionalId,
  Problems,
  RequiredId,
  searchOn,
} from './shared.js';

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CostRollDto {
  /** `HH:MM`, plain text (the legacy form wrongly showed a date picker here). */
  @OptionalPattern(TIME_OF_DAY, 'must be a time as HH:MM', 5)
  rollTimeStart?: string | null;

  @OptionalPattern(TIME_OF_DAY, 'must be a time as HH:MM', 5)
  rollTimeEnd?: string | null;

  @OptionalDecimalField(3)
  rollsPerMin?: string | null;

  @OptionalDecimalField(3)
  rollWt?: string | null;

  @OptionalDecimalField(3)
  defaultRpm?: string | null;

  @OptionalDecimalField(3)
  actualRpm?: string | null;

  @OptionalDecimalField(3)
  actualRevRoll?: string | null;

  /** Percent, 0 to 100. */
  @OptionalDecimalField(2)
  efficiency?: string | null;

  @OptionalDecimalField(3)
  hourlyProduction?: string | null;

  @OptionalDecimalField(2)
  knitRate?: string | null;

  @OptionalDecimalField(2)
  sampleCost?: string | null;
}

/** A record of a machine run. Nothing here is calculated: every figure is typed. */
export class CostSheetDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  machineId!: number;

  @RequiredId()
  customerId!: number;

  @DateField()
  processDate!: string;

  @OptionalText(50)
  shift?: string | null;

  @OptionalText(100)
  operatorName?: string | null;

  @OptionalText(100)
  clothType?: string | null;

  @OptionalText(50)
  gsm?: string | null;

  @OptionalDecimalField(2)
  sampleCost?: string | null;

  @OptionalText(1000)
  remarks?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one line' })
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CostRollDto)
  rolls!: CostRollDto[];
}

export class CostSheetListQuery extends DocumentListQuery {
  @OptionalId()
  machineId?: number;
}

const HEADER = `
  s.id, s.number, to_char(s.process_date, 'YYYY-MM-DD') AS "processDate", s.fiscal_year AS "fiscalYear",
  s.company_id AS "companyId", co.name AS company, s.machine_id AS "machineId", m.name AS machine,
  s.customer_id AS "customerId", cu.name AS customer, s.shift, s.operator_name AS "operatorName", s.cloth_type AS "clothType",
  s.gsm, s.sample_cost AS "sampleCost", s.remarks`;
const FROM = `cost_efficiency_sheets s JOIN companies co ON co.id = s.company_id JOIN machines m ON m.id = s.machine_id
  JOIN customers cu ON cu.id = s.customer_id`;

@Injectable()
export class CostSheetsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: CostSheetListQuery): Promise<Page<object>> {
    const where = documentFilters('s', 'process_date', query).add('s.machine_id = ?', query.machineId);
    searchOn(where, ['s.number', 'cu.name', 'm.name', 's.operator_name', 's.shift'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 's.process_date DESC, s.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE s.id = $1`, [id]);
    if (!header) notFound('Cost-efficiency sheet', id);
    const rolls = await this.dataSource.query(
      `SELECT id, line_no AS "lineNo", roll_time_start AS "rollTimeStart", roll_time_end AS "rollTimeEnd", rolls_per_min AS "rollsPerMin",
              roll_wt AS "rollWt", default_rpm AS "defaultRpm", actual_rpm AS "actualRpm", actual_rev_roll AS "actualRevRoll",
              efficiency, hourly_production AS "hourlyProduction", knit_rate AS "knitRate", sample_cost AS "sampleCost"
         FROM cost_efficiency_rolls WHERE sheet_id = $1 ORDER BY line_no`,
      [id],
    );
    return { ...header, rolls };
  }

  async create(dto: CostSheetDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      await this.validate(manager, dto);
      const number = await this.numbering.allocate(manager, dto.companyId, 'costeff', dto.processDate);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO cost_efficiency_sheets (company_id, machine_id, customer_id, number, process_date, shift, operator_name, cloth_type,
                gsm, sample_cost, remarks, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [dto.companyId, dto.machineId, dto.customerId, number, dto.processDate, dto.shift ?? null, dto.operatorName ?? null,
          dto.clothType ?? null, dto.gsm ?? null, dto.sampleCost ?? null, dto.remarks ?? null, user.id],
      );
      await this.writeRolls(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: CostSheetDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id FROM cost_efficiency_sheets WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Cost-efficiency sheet', id);
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        await this.validate(manager, dto);
        await manager.query(
          `UPDATE cost_efficiency_sheets SET machine_id=$2, customer_id=$3, process_date=$4, shift=$5, operator_name=$6, cloth_type=$7,
                  gsm=$8, sample_cost=$9, remarks=$10, updated_at=now() WHERE id=$1`,
          [id, dto.machineId, dto.customerId, dto.processDate, dto.shift ?? null, dto.operatorName ?? null, dto.clothType ?? null,
            dto.gsm ?? null, dto.sampleCost ?? null, dto.remarks ?? null],
        );
        await manager.query('DELETE FROM cost_efficiency_rolls WHERE sheet_id = $1', [id]);
        await this.writeRolls(manager, id, dto);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this sheet into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await this.dataSource.query('DELETE FROM cost_efficiency_sheets WHERE id = $1', [id]);
  }

  private async validate(manager: EntityManager, dto: CostSheetDto): Promise<void> {
    const problems = new Problems();
    dto.rolls.forEach((roll, index) => {
      if (roll.efficiency != null && parseScaled(roll.efficiency, 2) > 10_000n) problems.add(`rolls.${index}.efficiency`, 'must be between 0 and 100');
    });
    problems.throwIfAny();
    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    const [machine] = await manager.query('SELECT 1 FROM machines WHERE id = $1', [dto.machineId]);
    if (!machine) throw new RuleViolationError('MACHINE_NOT_FOUND', 'Machine does not exist', [{ field: 'machineId', message: 'does not exist' }]);
  }

  private async writeRolls(manager: EntityManager, sheetId: number, dto: CostSheetDto): Promise<void> {
    for (const [index, roll] of dto.rolls.entries()) {
      await manager.query(
        `INSERT INTO cost_efficiency_rolls (sheet_id, line_no, roll_time_start, roll_time_end, rolls_per_min, roll_wt, default_rpm,
                actual_rpm, actual_rev_roll, efficiency, hourly_production, knit_rate, sample_cost)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [sheetId, index + 1, roll.rollTimeStart ?? null, roll.rollTimeEnd ?? null, roll.rollsPerMin ?? null, roll.rollWt ?? null,
          roll.defaultRpm ?? null, roll.actualRpm ?? null, roll.actualRevRoll ?? null, roll.efficiency ?? null,
          roll.hourlyProduction ?? null, roll.knitRate ?? null, roll.sampleCost ?? null],
      );
    }
  }
}

@ApiTags('cost-efficiency')
@ApiBearerAuth(BEARER_AUTH)
@Controller('cost-efficiency')
export class CostSheetsController {
  constructor(private readonly sheets: CostSheetsService) {}

  @Get()
  @CheckAbility('read', 'Costeff')
  @ApiOperation({ summary: 'List cost-efficiency sheets, newest first' })
  list(@Query() query: CostSheetListQuery) {
    return this.sheets.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Costeff')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.sheets.get(id);
  }

  @Post()
  @CheckAbility('create', 'Costeff')
  create(@Body() dto: CostSheetDto, @CurrentUser() user: AuthUser) {
    return this.sheets.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Costeff')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: CostSheetDto) {
    return this.sheets.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Costeff')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.sheets.remove(id);
  }
}
