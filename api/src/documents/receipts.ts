import { Body, Controller, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, ValidateNested } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { isUniqueViolation } from '../common/db-errors.js';
import { OptionalText } from '../common/dto.js';
import { ConflictError, RuleViolationError } from '../common/errors/domain-error.js';
import type { Page } from '../common/pagination.js';
import { NumberingService } from '../numbering/numbering.service.js';
import { formatScaled, parseScaled, sum } from './decimal.js';
import { PAID_SQL } from './invoices.js';
import {
  assertCompanyAndCustomer,
  DateField,
  DocumentListQuery,
  documentFilters,
  listPage,
  notFound,
  OptionalDateField,
  OptionalDecimalField,
  OptionalId,
  Problems,
  RequiredId,
  searchOn,
  Where,
} from './shared.js';

export const PAYMENT_MODES = ['cash', 'cheque', 'online_transfer'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export class ReceiptLineDto {
  @RequiredId()
  invoiceId!: number;

  @OptionalDecimalField(2)
  receivedAmount?: string | null;

  /** Discount or short-payment adjustment. It settles the invoice like cash does. */
  @OptionalDecimalField(2)
  debitCharges?: string | null;
}

export class ReceiptDto {
  @RequiredId()
  companyId!: number;

  @RequiredId()
  customerId!: number;

  @DateField()
  receiptDate!: string;

  @IsIn(PAYMENT_MODES)
  paymentMode!: PaymentMode;

  @OptionalText(100)
  bank?: string | null;

  @OptionalText(100)
  branch?: string | null;

  @OptionalText(30)
  chequeNo?: string | null;

  @OptionalDateField()
  chequeDate?: string | null;

  /** Optional: a hint on the screen, never an error. */
  @OptionalText(50)
  onlineTransferId?: string | null;

  @OptionalText(1000)
  remarks?: string | null;

  @IsArray()
  @ArrayMinSize(1, { message: 'Enter an amount against at least one invoice' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  lines!: ReceiptLineDto[];
}

export class ReceiptListQuery extends DocumentListQuery {
  @IsOptional()
  @IsIn(['active', 'cancelled'])
  status?: 'active' | 'cancelled';
}

const HEADER = `
  r.id, r.number, to_char(r.receipt_date, 'YYYY-MM-DD') AS "receiptDate", r.fiscal_year AS "fiscalYear",
  r.company_id AS "companyId", co.name AS company, r.customer_id AS "customerId", cu.name AS customer,
  r.payment_mode AS "paymentMode", r.bank, r.branch, r.cheque_no AS "chequeNo", to_char(r.cheque_date, 'YYYY-MM-DD') AS "chequeDate",
  r.online_transfer_id AS "onlineTransferId", r.remarks,
  r.received_amount AS "receivedAmount", r.debit_amount AS "debitAmount", r.total_amount AS "totalAmount",
  CASE WHEN r.cancelled_at IS NULL THEN 'active' ELSE 'cancelled' END AS status,
  to_char(r.cancelled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "cancelledAt"`;
const FROM = 'receipts r JOIN companies co ON co.id = r.company_id JOIN customers cu ON cu.id = r.customer_id';

interface CleanLine {
  invoiceId: number;
  received: bigint;
  debit: bigint;
}

@Injectable()
export class ReceiptsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly numbering: NumberingService,
  ) {}

  list(query: ReceiptListQuery): Promise<Page<object>> {
    const where = documentFilters('r', 'receipt_date', query);
    if (query.status === 'active') where.raw('r.cancelled_at IS NULL');
    if (query.status === 'cancelled') where.raw('r.cancelled_at IS NOT NULL');
    searchOn(where, ['r.number', 'cu.name', 'r.cheque_no', 'r.online_transfer_id'], query.q);
    return listPage(this.dataSource.manager, { select: HEADER, from: FROM, order: 'r.receipt_date DESC, r.id DESC' }, where, query);
  }

  async get(id: number): Promise<object> {
    const [header] = await this.dataSource.query(`SELECT ${HEADER} FROM ${FROM} WHERE r.id = $1`, [id]);
    if (!header) notFound('Receipt', id);
    const lines = await this.dataSource.query(
      `SELECT l.id, l.invoice_id AS "invoiceId", i.number AS "invoiceNumber", to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate",
              i.net_amount AS "invoiceAmount", l.received_amount AS "receivedAmount", l.debit_charges AS "debitCharges"
         FROM receipt_lines l JOIN invoices i ON i.id = l.invoice_id WHERE l.receipt_id = $1 ORDER BY l.id`,
      [id],
    );
    return { ...header, lines };
  }

  /**
   * The customer's invoices that can still take money, with the outstanding balance the server computed.
   * When editing a receipt (`receiptId`), its own payments are left out so the balance is what the invoice can take.
   */
  async openInvoices(customerId: number, companyId: number | undefined, receiptId: number | undefined): Promise<object[]> {
    const where = new Where().add('i.customer_id = ?', customerId).add('i.company_id = ?', companyId).raw('i.cancelled_at IS NULL');
    where.params.push(receiptId ?? null);
    const receiptParam = `$${where.params.length}::int`;
    const own = `COALESCE((SELECT sum(rl.received_amount + rl.debit_charges) FROM receipt_lines rl
                           WHERE rl.receipt_id = ${receiptParam} AND rl.invoice_id = i.id), 0)::numeric(14,2)`;
    const rows = await this.dataSource.query(
      `SELECT i.id AS "invoiceId", i.number, to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", i.net_amount AS "invoiceAmount",
              GREATEST(i.net_amount - (${PAID_SQL} - ${own}), 0) AS outstanding, ${own} AS "appliedByThisReceipt"
         FROM invoices i ${where.sql} ORDER BY i.invoice_date, i.id`,
      where.params,
    );
    return rows.filter((row: { outstanding: string; appliedByThisReceipt: string }) => parseScaled(row.outstanding, 2) > 0n || parseScaled(row.appliedByThisReceipt, 2) > 0n);
  }

  async create(dto: ReceiptDto, user: AuthUser): Promise<object> {
    const id = await this.dataSource.transaction(async (manager) => {
      const lines = await this.validate(manager, dto, undefined);
      const number = await this.numbering.allocate(manager, dto.companyId, 'receipt', dto.receiptDate);
      const totals = this.totals(lines);
      const [{ id: newId }] = await manager.query(
        `INSERT INTO receipts (company_id, customer_id, number, receipt_date, payment_mode, bank, branch, cheque_no, cheque_date,
                online_transfer_id, remarks, received_amount, debit_amount, total_amount, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [dto.companyId, dto.customerId, number, dto.receiptDate, dto.paymentMode, ...this.modeValues(dto), totals.received, totals.debit,
          totals.total, user.id],
      );
      await this.writeLines(manager, newId, lines);
      return newId as number;
    });
    return this.get(id);
  }

  async update(id: number, dto: ReceiptDto): Promise<object> {
    try {
      await this.dataSource.transaction(async (manager) => {
        const [existing] = await manager.query('SELECT company_id, cancelled_at FROM receipts WHERE id = $1 FOR UPDATE', [id]);
        if (!existing) notFound('Receipt', id);
        if (existing.cancelled_at) throw new ConflictError('RECEIPT_CANCELLED', 'A cancelled receipt cannot be edited');
        if (existing.company_id !== dto.companyId) {
          throw new RuleViolationError('COMPANY_LOCKED', 'The company of a saved document cannot be changed', [
            { field: 'companyId', message: 'cannot be changed' },
          ]);
        }
        const lines = await this.validate(manager, dto, id);
        const totals = this.totals(lines);
        await manager.query(
          `UPDATE receipts SET customer_id=$2, receipt_date=$3, payment_mode=$4, bank=$5, branch=$6, cheque_no=$7, cheque_date=$8,
                  online_transfer_id=$9, remarks=$10, received_amount=$11, debit_amount=$12, total_amount=$13, updated_at=now()
            WHERE id=$1`,
          [id, dto.customerId, dto.receiptDate, dto.paymentMode, ...this.modeValues(dto), totals.received, totals.debit, totals.total],
        );
        await manager.query('DELETE FROM receipt_lines WHERE receipt_id = $1', [id]);
        await this.writeLines(manager, id, lines);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('NUMBER_TAKEN', 'Changing the date moves this receipt into a fiscal year that already has its number');
      }
      throw error;
    }
    return this.get(id);
  }

  /** Receipts are cancelled, never deleted. The invoices it paid owe that money again. */
  async cancel(id: number): Promise<object> {
    await this.dataSource.transaction(async (manager) => {
      const [receipt] = await manager.query('SELECT cancelled_at FROM receipts WHERE id = $1 FOR UPDATE', [id]);
      if (!receipt) notFound('Receipt', id);
      if (receipt.cancelled_at) throw new ConflictError('ALREADY_CANCELLED', 'This receipt is already cancelled');
      await manager.query('UPDATE receipts SET cancelled_at = now(), updated_at = now() WHERE id = $1', [id]);
    });
    return this.get(id);
  }

  private modeValues(dto: ReceiptDto): unknown[] {
    // Bank, branch and cheque details belong to a cheque; the transfer id to an online payment.
    const cheque = dto.paymentMode === 'cheque';
    return [dto.bank ?? null, dto.branch ?? null, cheque ? (dto.chequeNo ?? null) : null, cheque ? (dto.chequeDate ?? null) : null,
      dto.paymentMode === 'online_transfer' ? (dto.onlineTransferId ?? null) : null, dto.remarks ?? null];
  }

  private totals(lines: CleanLine[]): { received: string; debit: string; total: string } {
    const received = sum(lines.map((line) => line.received));
    const debit = sum(lines.map((line) => line.debit));
    return { received: formatScaled(received, 2), debit: formatScaled(debit, 2), total: formatScaled(received + debit, 2) };
  }

  /** Validates, then returns the lines that actually carry money (received + debit > 0). */
  private async validate(manager: EntityManager, dto: ReceiptDto, receiptId: number | undefined): Promise<CleanLine[]> {
    const problems = new Problems();
    if (dto.paymentMode === 'cheque') {
      if (!dto.chequeNo) problems.add('chequeNo', 'Cheque number is required');
      if (!dto.chequeDate) problems.add('chequeDate', 'Cheque date is required');
    }
    const lines: CleanLine[] = [];
    const seen = new Set<number>();
    dto.lines.forEach((line, index) => {
      if (seen.has(line.invoiceId)) problems.add(`lines.${index}.invoiceId`, 'this invoice is listed twice');
      seen.add(line.invoiceId);
      const received = parseScaled(line.receivedAmount ?? '0', 2);
      const debit = parseScaled(line.debitCharges ?? '0', 2);
      if (received + debit > 0n) lines.push({ invoiceId: line.invoiceId, received, debit });
    });
    if (lines.length === 0) problems.add('lines', 'Enter an amount against at least one invoice');
    problems.throwIfAny();

    await assertCompanyAndCustomer(manager, dto.companyId, dto.customerId);
    // Lock the invoices in id order so two receipts for the same invoice are judged one after the other.
    const ids = lines.map((line) => line.invoiceId).sort((a, b) => a - b);
    const invoices: Array<{ id: number; number: string; company_id: number; customer_id: number; net_amount: string; cancelled_at: Date | null }> =
      await manager.query(
        'SELECT id, number, company_id, customer_id, net_amount, cancelled_at FROM invoices WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE',
        [ids],
      );
    const byId = new Map(invoices.map((invoice) => [invoice.id, invoice]));

    for (const [index, line] of dto.lines.entries()) {
      const clean = lines.find((candidate) => candidate.invoiceId === line.invoiceId);
      if (!clean) continue;
      const invoice = byId.get(line.invoiceId);
      if (!invoice || invoice.company_id !== dto.companyId || invoice.customer_id !== dto.customerId) {
        problems.add(`lines.${index}.invoiceId`, 'must be an invoice of this company and customer');
        continue;
      }
      if (invoice.cancelled_at) {
        problems.add(`lines.${index}.invoiceId`, `${invoice.number} is cancelled and cannot receive money`);
        continue;
      }
      const [{ others }] = await manager.query(
        `SELECT COALESCE(sum(rl.received_amount + rl.debit_charges), 0) AS others
           FROM receipt_lines rl JOIN receipts r ON r.id = rl.receipt_id
          WHERE rl.invoice_id = $1 AND r.cancelled_at IS NULL AND ($2::int IS NULL OR r.id <> $2)`,
        [invoice.id, receiptId ?? null],
      );
      const [{ own }] = await manager.query(
        `SELECT COALESCE(sum(received_amount + debit_charges), 0) AS own FROM receipt_lines WHERE receipt_id = $1 AND invoice_id = $2`,
        [receiptId ?? null, invoice.id],
      );
      const capacity = parseScaled(invoice.net_amount, 2) - parseScaled(others, 2);
      const applied = clean.received + clean.debit;
      const previous = parseScaled(own, 2);
      // History that is already over-paid may be saved unchanged or reduced; only an increase above what the invoice can take is refused.
      if (applied > capacity && applied > previous) {
        problems.add(`lines.${index}.receivedAmount`, `More than the outstanding balance of ${formatScaled(capacity > 0n ? capacity : 0n, 2)}`);
      }
    }
    problems.throwIfAny();
    return lines;
  }

  private async writeLines(manager: EntityManager, receiptId: number, lines: CleanLine[]): Promise<void> {
    for (const line of lines) {
      await manager.query('INSERT INTO receipt_lines (receipt_id, invoice_id, received_amount, debit_charges) VALUES ($1,$2,$3,$4)', [
        receiptId,
        line.invoiceId,
        formatScaled(line.received, 2),
        formatScaled(line.debit, 2),
      ]);
    }
  }
}

export class OpenInvoicesQuery {
  @RequiredId()
  customerId!: number;

  @OptionalId()
  companyId?: number;

  /** When editing a receipt: its own earlier payments are left out of the balance. */
  @OptionalId()
  receiptId?: number;
}

@ApiTags('receipts')
@ApiBearerAuth(BEARER_AUTH)
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Get()
  @CheckAbility('read', 'Receipt')
  @ApiOperation({ summary: 'List receipts, newest first' })
  list(@Query() query: ReceiptListQuery) {
    return this.receipts.list(query);
  }

  @Get('open-invoices')
  @CheckAbility('read', 'Receipt')
  @ApiOperation({ summary: "A customer's invoices that can still take money, with the server-computed outstanding balance" })
  openInvoices(@Query() query: OpenInvoicesQuery) {
    return this.receipts.openInvoices(query.customerId, query.companyId, query.receiptId);
  }

  @Get(':id')
  @CheckAbility('read', 'Receipt')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.receipts.get(id);
  }

  @Post()
  @CheckAbility('create', 'Receipt')
  @ApiOperation({ summary: 'Record a payment against one or more invoices. More than the outstanding balance is refused.' })
  create(@Body() dto: ReceiptDto, @CurrentUser() user: AuthUser) {
    return this.receipts.create(dto, user);
  }

  @Put(':id')
  @CheckAbility('update', 'Receipt')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: ReceiptDto) {
    return this.receipts.update(id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @CheckAbility('cancel', 'Receipt')
  cancel(@Param('id', ParseIntPipe) id: number) {
    return this.receipts.cancel(id);
  }
}
