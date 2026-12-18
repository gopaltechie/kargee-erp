import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsOptional, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isForeignKeyViolation, isUniqueViolation } from '../common/db-errors.js';
import { OptionalPattern, OptionalText, PHONE_PATTERN } from '../common/dto.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import type { Page } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import {
  assertCompanyAndCustomer,
  DateField,
  DocumentListQuery,
  documentFilters,
  listPage,
  notFound,
  Problems,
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

export class QuoteDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  customerId!: number;

  @DateField()
  quoteDate!: string;

  @OptionalText(2000)
  note?: string | null;

  @OptionalText(150)
  approver?: string | null;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  approverPhone?: string | null;

  @OptionalText(150)
  @IsOptional()
  @IsEmail()
  approverEmail?: string | null;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => StyledLineDto)
  lines!: StyledLineDto[];
}

export class QuoteListQuery extends DocumentListQuery {}

const HEADER = `
  q.id, q.number, to_char(q.quote_date, 'YYYY-MM-DD') AS "quoteDate", q.fiscal_year AS "fiscalYear",
  q.company_id AS "companyId", co.name AS company, q.customer_id AS "customerId", cu.name AS customer,
  q.approver, q.approver_phone AS "approverPhone", q.approver_email AS "approverEmail", q.note,
  q.total_weight AS "totalWeight"`;
const FROM = 'quotes q JOIN companies co ON co.id = q.company_id JOIN customers cu ON cu.id = q.customer_id';

@Injectable()
export class QuotesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: QuoteListQuery): Promise<Page<object>> {
    const where = searchOn(documentFilters('q', 'quote_date', query), ['q.number', 'cu.name', 'q.approver'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'q.quote_date DESC, q.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE q.id = $1`, [id]);
    if (!header) notFound('Quote', id);
    const lines = await this.dataSource.query(
      `SELECT ${STYLED_LINE_SELECT} FROM ${styledLineJoins('quote_lines')} WHERE l.quote_id = $1 ORDER BY l.line_no`,
      [id],
    );
    const contracts = await this.dataSource.query(
      'SELECT c.id, c.number FROM contract_quotes cq JOIN contracts c ON c.id = cq.contract_id WHERE cq.quote_id = $1 ORDER BY c.id',
      [id],
    );
    return { ...header, lines, usedByContracts: contracts };
  }

  async create(dto: QuoteDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      await this.validate(manager, dto);
      const number = await this.numbering.allocate(manager, dto.companyId, 'quote', dto.quoteDate);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO quotes (company_id, customer_id, number, quote_date, approver, approver_phone, approver_email, note, total_weight, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [dto.companyId, dto.customerId, number, dto.quoteDate, dto.approver ?? null, dto.approverPhone ?? null,
          dto.approverEmail ?? null, dto.note ?? null, totalStyledWeight(dto.lines), user.id],
      );
      await this.writeLines(manager, newId, dto);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: QuoteDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id FROM quotes WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Quote', id);
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        await this.validate(manager, dto);
        await manager.query(
          `UPDATE quotes SET customer_id=$2, quote_date=$3, approver=$4, approver_phone=$5, approver_email=$6, note=$7,
                  total_weight=$8, updated_at=now() WHERE id=$1`,
          [id, dto.customerId, dto.quoteDate, dto.approver ?? null, dto.approverPhone ?? null, dto.approverEmail ?? null,
            dto.note ?? null, totalStyledWeight(dto.lines)],
        );
        await manager.query('DELETE FROM quote_lines WHERE quote_id = $1', [id]);
        await this.writeLines(manager, id, dto);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this quote into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    try {
      await this.dataSource.query('DELETE FROM quotes WHERE id = $1', [id]);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new ConflictError('IN_USE', 'This document is used by a contract and cannot be deleted');
      }
      throw error;
    }
  }

  private async validate(manager: DataSource['manager'], dto: QuoteDto): Promise<void> {
    const problems = new Problems();
    checkStyledLines(dto.lines, problems);
    problems.throwIfAny();
    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    await assertStyledLookups(manager, dto.lines);
  }

  private async writeLines(manager: DataSource['manager'], quoteId: number, dto: QuoteDto): Promise<void> {
    for (const [index, line] of dto.lines.entries()) {
      const { weight, rate } = storedWeightAndRate(line);
      await manager.query(
        `INSERT INTO quote_lines (quote_id, line_no, style_id, count_id, dia_id, gsm_id, is_sample, weight, rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [quoteId, index + 1, line.styleId, line.countId ?? null, line.diaId ?? null, line.gsmId ?? null, line.isSample ?? false, weight, rate],
      );
    }
  }
}

@ApiTags('quotes')
@ApiBearerAuth(BEARER_AUTH)
@Controller('quotes')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get()
  @CheckAbility('read', 'Quote')
  @ApiOperation({ summary: 'List quotes, newest first' })
  list(@Query() query: QuoteListQuery) {
    return this.quotes.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Quote')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.quotes.get(id);
  }

  @Post()
  @CheckAbility('create', 'Quote')
  @ApiOperation({ summary: 'Create a quote. The number is allocated by the server.' })
  create(@Body() dto: QuoteDto, @CurrentUser() user: AuthUser) {
    return this.quotes.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Quote')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: QuoteDto) {
    return this.quotes.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Quote')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.quotes.remove(id);
  }
}
