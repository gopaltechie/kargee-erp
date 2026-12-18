import { Body, Controller, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isUniqueViolation } from '../common/db-errors.js';
import { OptionalText, RequiredText } from '../common/dto.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import type { Page } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import { parseScaled } from './decimal.js';
import { calculateInvoice, taxProblem } from './invoice-calc.js';
import {
  assertCompanyAndCustomer,
  assertLinked,
  assertLookups,
  DateField,
  DecimalField,
  DocumentListQuery,
  documentFilters,
  listPage,
  notFound,
  OptionalDateField,
  OptionalDecimalField,
  OptionalId,
  parseIds,
  Problems,
  RequiredId,
  searchOn,
} from './shared.js';

export class InvoiceLineDto {
  /** The delivery challan this line bills, when it came from one. */
  @OptionalId()
  dcId?: number | null;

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

export class InvoiceDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  customerId!: number;

  @DateField()
  invoiceDate!: string;

  @OptionalText(100)
  paymentTerms?: string | null;

  @OptionalText(100)
  supplierRef?: string | null;

  @OptionalText(100)
  otherReference?: string | null;

  @OptionalText(100)
  buyerOrderNo?: string | null;

  @OptionalDateField()
  buyerDate?: string | null;

  @OptionalText(100)
  despatchDocNo?: string | null;

  @OptionalText(100)
  despatchedThrough?: string | null;

  @OptionalText(100)
  destination?: string | null;

  @OptionalDateField()
  deliveryNoteDate?: string | null;

  @OptionalText(1000)
  deliveryDetails?: string | null;

  @OptionalDecimalField(2)
  cgstPercent?: string | null;

  @OptionalDecimalField(2)
  sgstPercent?: string | null;

  @OptionalDecimalField(2)
  igstPercent?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one line' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineDto)
  lines!: InvoiceLineDto[];
}

export class InvoiceListQuery extends DocumentListQuery {
  @IsOptional()
  @IsIn(['pending', 'paid', 'cancelled'])
  status?: 'pending' | 'paid' | 'cancelled';
}

/** What the live receipts have applied to an invoice. Cancelled receipts count for nothing. */
export const PAID_SQL = `COALESCE((SELECT sum(rl.received_amount + rl.debit_charges)
                                     FROM receipt_lines rl JOIN receipts r ON r.id = rl.receipt_id
                                    WHERE rl.invoice_id = i.id AND r.cancelled_at IS NULL), 0)`;
/** Outstanding balance: never stored, never below zero, zero once cancelled. */
export const BALANCE_SQL = `CASE WHEN i.cancelled_at IS NOT NULL THEN 0::numeric(14,2) ELSE GREATEST(i.net_amount - ${PAID_SQL}, 0)::numeric(14,2) END`;
export const STATUS_SQL = `CASE WHEN i.cancelled_at IS NOT NULL THEN 'cancelled' WHEN ${BALANCE_SQL} <= 0 THEN 'paid' ELSE 'pending' END`;

const HEADER = `
  i.id, i.number, to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", i.fiscal_year AS "fiscalYear",
  i.company_id AS "companyId", co.name AS company, i.customer_id AS "customerId", cu.name AS customer,
  i.payment_terms AS "paymentTerms", i.supplier_ref AS "supplierRef", i.other_reference AS "otherReference",
  i.buyer_order_no AS "buyerOrderNo", to_char(i.buyer_date, 'YYYY-MM-DD') AS "buyerDate",
  i.despatch_doc_no AS "despatchDocNo", i.despatched_through AS "despatchedThrough", i.destination,
  to_char(i.delivery_note_date, 'YYYY-MM-DD') AS "deliveryNoteDate", i.delivery_details AS "deliveryDetails",
  i.cgst_percent AS "cgstPercent", i.sgst_percent AS "sgstPercent", i.igst_percent AS "igstPercent",
  i.total_weight AS "totalWeight", i.total_amount AS "totalAmount", i.cgst_amount AS "cgstAmount", i.sgst_amount AS "sgstAmount",
  i.igst_amount AS "igstAmount", i.total_tax_amount AS "totalTaxAmount", i.rounded_off AS "roundedOff", i.net_amount AS "netAmount",
  ${BALANCE_SQL} AS outstanding, ${STATUS_SQL} AS status, to_char(i.cancelled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "cancelledAt"`;
const FROM = 'invoices i JOIN companies co ON co.id = i.company_id JOIN customers cu ON cu.id = i.customer_id';

export interface InvoiceWarning {
  dcId: number;
  message: string;
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: InvoiceListQuery): Promise<Page<object>> {
    const where = documentFilters('i', 'invoice_date', query);
    if (query.status) where.raw(`${STATUS_SQL} = '${query.status}'`); // status is validated against a fixed list
    searchOn(where, ['i.number', 'cu.name'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'i.invoice_date DESC, i.id DESC' }, where, query);
  }

  async get(id: number, warnings: InvoiceWarning[] = []): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE i.id = $1`, [id]);
    if (!header) notFound('Invoice', id);
    const lines = await this.dataSource.query(
      `SELECT l.id, l.line_no AS "lineNo", l.dc_id AS "dcId", d.number AS "dcNumber", l.description, l.hsn_id AS "hsnId", h.name AS hsn,
              l.weight, l.rate, l.per, l.amount
         FROM invoice_lines l LEFT JOIN delivery_challans d ON d.id = l.dc_id LEFT JOIN lookup_options h ON h.id = l.hsn_id
        WHERE l.invoice_id = $1 ORDER BY l.line_no`,
      [id],
    );
    const receipts = await this.dataSource.query(
      `SELECT r.id, r.number, (rl.received_amount + rl.debit_charges) AS applied, (r.cancelled_at IS NOT NULL) AS cancelled
         FROM receipt_lines rl JOIN receipts r ON r.id = rl.receipt_id WHERE rl.invoice_id = $1 ORDER BY r.id`,
      [id],
    );
    return { ...header, lines, receipts, warnings };
  }

  /** Fabric and sample lines of the chosen challans, ready to be priced. The rate is left for the user. */
  async prefill(dcIds: number[]): Promise<object> {
    if (dcIds.length === 0) return { lines: [], warnings: [] };
    const lines = await this.dataSource.query(
      `SELECT l.dc_id AS "dcId", d.number AS "dcNumber",
              COALESCE(NULLIF(btrim(concat_ws(' ', pa.name, ct.name, dia.name, gsm.name)), ''), initcap(l.line_type::text)) AS description,
              (SELECT id FROM lookup_options WHERE kind = 'hsn' AND name = '6006') AS "hsnId", '6006' AS hsn,
              l.weight, 'Kgs' AS per
         FROM dc_lines l JOIN delivery_challans d ON d.id = l.dc_id
         LEFT JOIN lookup_options pa ON pa.id = l.particulars_id LEFT JOIN lookup_options ct ON ct.id = l.count_id
         LEFT JOIN lookup_options dia ON dia.id = l.dia_id LEFT JOIN lookup_options gsm ON gsm.id = l.gsm_id
        WHERE l.dc_id = ANY($1::int[]) AND l.line_type IN ('fabric', 'sample') ORDER BY l.dc_id, l.line_no`,
      [dcIds],
    );
    return { lines, warnings: await this.billedWarnings(this.dataSource.manager, dcIds, undefined) };
  }

  async create(dto: InvoiceDto, user: AuthUser): Promise<object> {
    const { id, warnings } = await this.dataSource.transaction(async (manager) => {
      const dcIds = await this.validate(manager, dto);
      const figures = calculateInvoice(dto.lines, dto);
      const number = await this.numbering.allocate(manager, dto.companyId, 'invoice', dto.invoiceDate);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO invoices (company_id, customer_id, number, invoice_date, payment_terms, supplier_ref, other_reference, buyer_order_no,
                buyer_date, despatch_doc_no, despatched_through, destination, delivery_note_date, delivery_details,
                cgst_percent, sgst_percent, igst_percent, total_weight, total_amount, cgst_amount, sgst_amount, igst_amount,
                total_tax_amount, rounded_off, net_amount, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING id`,
        [dto.companyId, dto.customerId, number, dto.invoiceDate, ...this.headerValues(dto), figures.totalWeight, figures.totalAmount,
          figures.cgstAmount, figures.sgstAmount, figures.igstAmount, figures.totalTaxAmount, figures.roundedOff, figures.netAmount, user.id],
      );
      await this.writeLines(manager, newId, dto, figures.lineAmounts);
      return { id: newId as number, warnings: await this.billedWarnings(manager, dcIds, newId) };
    });
    return this.get(id, warnings);
  }

  async update(id: number, dto: InvoiceDto): Promise<object> {
    try {
      const warnings = await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id, cancelled_at FROM invoices WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Invoice', id);
        if (existing.cancelled_at) throw new ConflictError('INVOICE_CANCELLED', 'A cancelled invoice cannot be edited');
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        const dcIds = await this.validate(manager, dto);
        const figures = calculateInvoice(dto.lines, dto);
        await manager.query(
          `UPDATE invoices SET customer_id=$2, invoice_date=$3, payment_terms=$4, supplier_ref=$5, other_reference=$6, buyer_order_no=$7,
                  buyer_date=$8, despatch_doc_no=$9, despatched_through=$10, destination=$11, delivery_note_date=$12, delivery_details=$13,
                  cgst_percent=$14, sgst_percent=$15, igst_percent=$16, total_weight=$17, total_amount=$18, cgst_amount=$19,
                  sgst_amount=$20, igst_amount=$21, total_tax_amount=$22, rounded_off=$23, net_amount=$24, updated_at=now()
            WHERE id=$1`,
          [id, dto.customerId, dto.invoiceDate, ...this.headerValues(dto), figures.totalWeight, figures.totalAmount, figures.cgstAmount,
            figures.sgstAmount, figures.igstAmount, figures.totalTaxAmount, figures.roundedOff, figures.netAmount],
        );
        await manager.query('DELETE FROM invoice_lines WHERE invoice_id = $1', [id]);
        await this.writeLines(manager, id, dto, figures.lineAmounts);
        return this.billedWarnings(manager, dcIds, id);
      });
      return await this.get(id, warnings);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this invoice into a fiscal year that already has its number');
      }
      throw error;
    }
  }

  /** Invoices are cancelled, never deleted. A cancelled invoice releases its challans and owes nothing. */
  async cancel(id: number): Promise<object> {
    await this.dataSource.transaction(async (manager) => {
      const [invoice] = await manager.query('SELECT cancelled_at FROM invoices WHERE id = $1 FOR UPDATE', [id]);
      if (!invoice) notFound('Invoice', id);
      if (invoice.cancelled_at) throw new ConflictError('ALREADY_CANCELLED', 'This invoice is already cancelled');
      const live: Array<{ number: string }> = await manager.query(
        `SELECT r.number FROM receipt_lines rl JOIN receipts r ON r.id = rl.receipt_id
          WHERE rl.invoice_id = $1 AND r.cancelled_at IS NULL AND rl.received_amount + rl.debit_charges > 0 ORDER BY r.id`,
        [id],
      );
      if (live.length > 0) {
        throw new ConflictError('HAS_LIVE_RECEIPTS', `Cancel receipt ${live.map((receipt) => receipt.number).join(', ')} first`);
      }
      await manager.query('UPDATE invoices SET cancelled_at = now(), updated_at = now() WHERE id = $1', [id]);
    });
    return this.get(id);
  }

  private headerValues(dto: InvoiceDto): unknown[] {
    return [dto.paymentTerms, dto.supplierRef, dto.otherReference, dto.buyerOrderNo, dto.buyerDate, dto.despatchDocNo,
      dto.despatchedThrough, dto.destination, dto.deliveryNoteDate, dto.deliveryDetails,
      dto.cgstPercent, dto.sgstPercent, dto.igstPercent].map((value) => value ?? null);
  }

  /** Returns the challan ids on the lines, after checking everything. */
  private async validate(manager: EntityManager, dto: InvoiceDto): Promise<number[]> {
    const problems = new Problems();
    for (const field of ['cgstPercent', 'sgstPercent', 'igstPercent'] as const) {
      const value = dto[field];
      if (value != null && parseScaled(value, 2) > 10_000n) problems.add(field, 'must be between 0 and 100');
    }
    const tax = taxProblem(dto);
    if (tax) problems.add(dto.igstPercent && parseScaled(dto.igstPercent, 2) > 0n ? 'igstPercent' : 'cgstPercent', tax);
    dto.lines.forEach((line, index) => {
      if (!line.description?.trim()) problems.add(`lines.${index}.description`, 'must not be empty');
      if (parseScaled(line.weight, 3) <= 0n) problems.add(`lines.${index}.weight`, 'must be greater than zero');
    });
    problems.throwIfAny();
    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    await assertLookups(manager, dto.lines.map((line, index) => ({ id: line.hsnId, kind: 'hsn' as const, field: `lines.${index}.hsnId` })));
    const dcIds = dto.lines.flatMap((line) => (line.dcId == null ? [] : [line.dcId]));
    return assertLinked(manager, 'delivery_challans', dcIds, dto.companyId, dto.customerId, 'lines.dcId');
  }

  private async writeLines(manager: EntityManager, invoiceId: number, dto: InvoiceDto, amounts: string[]): Promise<void> {
    for (const [index, line] of dto.lines.entries()) {
      await manager.query(
        `INSERT INTO invoice_lines (invoice_id, line_no, dc_id, description, hsn_id, weight, rate, per, amount)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [invoiceId, index + 1, line.dcId ?? null, line.description.trim(), line.hsnId ?? null, line.weight, line.rate, line.per, amounts[index]],
      );
    }
  }

  /** A challan already on another live invoice is allowed, with a warning. */
  private async billedWarnings(manager: EntityManager, dcIds: number[], exceptInvoiceId: number | undefined): Promise<InvoiceWarning[]> {
    if (dcIds.length === 0) return [];
    const rows: Array<{ dc_id: number; dc_number: string; invoice_number: string }> = await manager.query(
      `SELECT DISTINCT il.dc_id, d.number AS dc_number, i.number AS invoice_number
         FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id JOIN delivery_challans d ON d.id = il.dc_id
        WHERE il.dc_id = ANY($1::int[]) AND i.cancelled_at IS NULL AND ($2::int IS NULL OR i.id <> $2)
        ORDER BY il.dc_id, i.number`,
      [dcIds, exceptInvoiceId ?? null],
    );
    return rows.map((row) => ({
      dcId: row.dc_id,
      message: `${row.dc_number} is already on ${row.invoice_number}. Make sure the same goods are not billed twice.`,
    }));
  }
}

@ApiTags('invoices')
@ApiBearerAuth(BEARER_AUTH)
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @CheckAbility('read', 'Invoice')
  @ApiOperation({ summary: 'List invoices with outstanding balance and status (pending, paid, cancelled), newest first' })
  list(@Query() query: InvoiceListQuery) {
    return this.invoices.list(query);
  }

  @Get('prefill')
  @CheckAbility('read', 'Invoice')
  @ApiOperation({ summary: 'Fabric and sample lines of the chosen challans (?ids=1,2), with a warning for any already billed' })
  prefill(@Query('ids') ids?: string) {
    return this.invoices.prefill(parseIds(ids));
  }

  @Get(':id')
  @CheckAbility('read', 'Invoice')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.invoices.get(id);
  }

  @Post()
  @CheckAbility('create', 'Invoice')
  @ApiOperation({ summary: 'Create an invoice. The server computes every amount; figures sent are ignored.' })
  create(@Body() dto: InvoiceDto, @CurrentUser() user: AuthUser) {
    return this.invoices.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Invoice')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: InvoiceDto) {
    return this.invoices.update(id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @CheckAbility('cancel', 'Invoice')
  @ApiOperation({ summary: 'Cancel an invoice. Refused while a live receipt pays it.' })
  cancel(@Param('id', ParseIntPipe) id: number) {
    return this.invoices.cancel(id);
  }
}
