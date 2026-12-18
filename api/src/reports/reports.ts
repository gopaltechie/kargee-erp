import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { BEARER_AUTH } from '../app.constants.js';
import { CheckAbility } from '../auth/auth.decorators.js';
import { NotFoundError } from '../common/errors/domain-error.js';
import { fiscalYearOf, todayIst } from '../common/fiscal-year.js';
import { formatScaled, parseScaled, sum } from '../documents/decimal.js';
import { BALANCE_SQL } from '../documents/invoices.js';
import { OptionalDateField, OptionalId, RequiredId, Where } from '../documents/shared.js';

export class TallyQuery {
  @RequiredId()
  customerId!: number;

  @OptionalId()
  styleId?: number;

  /** Only labels the printed report; the figures never depend on it. */
  @OptionalId()
  companyId?: number;

  @OptionalDateField()
  from?: string;

  @OptionalDateField()
  to?: string;
}

export class OutstandingQuery {
  @OptionalId()
  customerId?: number;

  @OptionalId()
  companyId?: number;

  @OptionalDateField()
  from?: string;

  @OptionalDateField()
  to?: string;
}

export class DashboardQuery {
  @OptionalId()
  companyId?: number;

  @OptionalDateField()
  from?: string;

  @OptionalDateField()
  to?: string;
}

interface ReceivedRow {
  grnId: number;
  grnNumber: string;
  grnDate: string;
  partyDcNo: string | null;
  color: string | null;
  count: string;
  dcWt: string | null;
  excess: string | null;
  shortage: string | null;
}

interface DeliveredRow {
  dcId: number;
  dcNumber: string;
  dcDate: string;
  lineType: 'fabric' | 'yarn';
  description: string | null;
  rolls: number;
  weight: string;
}

const w3 = (text: string | null | undefined): bigint => parseScaled(text ?? '0', 3);

@Injectable()
export class ReportsService {
  constructor(private readonly dataSource: DataSource) {}

  /** Yarn received (by the customer's own DC weight) against fabric and yarn delivered. Sample lines are neither shown nor counted. */
  async tally(query: TallyQuery): Promise<object> {
    const [customer] = await this.dataSource.query('SELECT id, name FROM customers WHERE id = $1', [query.customerId]);
    if (!customer) throw new NotFoundError('CUSTOMER_NOT_FOUND', `Customer ${query.customerId} not found`);
    const [company] = query.companyId == null ? [null] : await this.dataSource.query('SELECT id, name FROM companies WHERE id = $1', [query.companyId]);

    const grnWhere = new Where().add('g.customer_id = ?', query.customerId).add('g.style_id = ?', query.styleId)
      .add('g.grn_date >= ?', query.from).add('g.grn_date <= ?', query.to);
    const received: ReceivedRow[] = await this.dataSource.query(
      `SELECT g.id AS "grnId", g.number AS "grnNumber", to_char(g.grn_date, 'YYYY-MM-DD') AS "grnDate", g.party_dc_no AS "partyDcNo",
              cl.name AS color, ct.name AS count, l.dc_wt AS "dcWt", l.excess, l.shortage
         FROM grn_lines l JOIN grns g ON g.id = l.grn_id JOIN lookup_options ct ON ct.id = l.count_id
         LEFT JOIN lookup_options cl ON cl.id = l.color_id ${grnWhere.sql} ORDER BY g.grn_date, g.id, l.line_no`,
      grnWhere.params,
    );

    const dcWhere = new Where().add('d.customer_id = ?', query.customerId).add('d.style_id = ?', query.styleId)
      .add('d.dc_date >= ?', query.from).add('d.dc_date <= ?', query.to).raw(`l.line_type IN ('fabric', 'yarn')`);
    const delivered: DeliveredRow[] = await this.dataSource.query(
      `SELECT d.id AS "dcId", d.number AS "dcNumber", to_char(d.dc_date, 'YYYY-MM-DD') AS "dcDate", l.line_type AS "lineType",
              concat_ws(' ', pa.name, ct.name, dia.name, gsm.name) AS description, l.rolls, l.weight
         FROM dc_lines l JOIN delivery_challans d ON d.id = l.dc_id
         LEFT JOIN lookup_options pa ON pa.id = l.particulars_id LEFT JOIN lookup_options ct ON ct.id = l.count_id
         LEFT JOIN lookup_options dia ON dia.id = l.dia_id LEFT JOIN lookup_options gsm ON gsm.id = l.gsm_id
        ${dcWhere.sql} ORDER BY d.dc_date, d.id, l.line_no`,
      dcWhere.params,
    );

    const dcWeight = sum(received.map((row) => w3(row.dcWt)));
    const excess = sum(received.map((row) => w3(row.excess)));
    const shortage = sum(received.map((row) => w3(row.shortage)));
    const receivedTotal = dcWeight + excess - shortage;
    const fabricRows = delivered.filter((row) => row.lineType === 'fabric');
    const yarnRows = delivered.filter((row) => row.lineType === 'yarn');
    const fabric = sum(fabricRows.map((row) => w3(row.weight)));
    const yarn = sum(yarnRows.map((row) => w3(row.weight)));
    const deliveredTotal = fabric + yarn;

    return {
      customer,
      company,
      filters: { styleId: query.styleId ?? null, from: query.from ?? null, to: query.to ?? null },
      received,
      delivered: { fabric: fabricRows, yarn: yarnRows },
      totals: {
        dcWeight: formatScaled(dcWeight, 3),
        excess: formatScaled(excess, 3),
        shortage: formatScaled(shortage, 3),
        receivedTotal: formatScaled(receivedTotal, 3),
        deliveredFabric: formatScaled(fabric, 3),
        deliveredYarn: formatScaled(yarn, 3),
        deliveredTotal: formatScaled(deliveredTotal, 3),
        // Positive: more yarn came in than went out.
        difference: formatScaled(receivedTotal - deliveredTotal, 3),
      },
    };
  }

  /** Live invoices that still carry a balance, per customer, using the derived balance. */
  async outstanding(query: OutstandingQuery): Promise<object> {
    const where = new Where()
      .add('i.customer_id = ?', query.customerId)
      .add('i.company_id = ?', query.companyId)
      .add('i.invoice_date >= ?', query.from)
      .add('i.invoice_date <= ?', query.to)
      .raw('i.cancelled_at IS NULL');
    const rows: Array<{ customerId: number; customer: string; invoiceId: number; number: string; invoiceDate: string; netAmount: string; balance: string }> =
      await this.dataSource.query(
        `SELECT * FROM (
           SELECT i.customer_id AS "customerId", cu.name AS customer, i.id AS "invoiceId", i.number,
                  to_char(i.invoice_date, 'YYYY-MM-DD') AS "invoiceDate", i.net_amount AS "netAmount", ${BALANCE_SQL} AS balance,
                  i.invoice_date AS sort_date
             FROM invoices i JOIN customers cu ON cu.id = i.customer_id ${where.sql}
         ) x WHERE balance > 0 ORDER BY lower(customer), customer, sort_date, "invoiceId"`,
        where.params,
      );

    const customers: Array<{ customerId: number; customer: string; invoiceCount: number; totalBalance: string; invoices: object[] }> = [];
    for (const row of rows) {
      let entry = customers.at(-1);
      if (!entry || entry.customerId !== row.customerId) {
        entry = { customerId: row.customerId, customer: row.customer, invoiceCount: 0, totalBalance: '0.00', invoices: [] };
        customers.push(entry);
      }
      entry.invoiceCount += 1;
      entry.totalBalance = formatScaled(parseScaled(entry.totalBalance, 2) + parseScaled(row.balance, 2), 2);
      entry.invoices.push({ invoiceId: row.invoiceId, number: row.number, invoiceDate: row.invoiceDate, netAmount: row.netAmount, balance: row.balance });
    }
    const grandTotal = sum(customers.map((entry) => parseScaled(entry.totalBalance, 2)));
    return {
      filters: { customerId: query.customerId ?? null, from: query.from ?? null, to: query.to ?? null },
      customers,
      invoiceCount: rows.length,
      grandTotal: formatScaled(grandTotal, 2),
    };
  }

  /**
   * Counts for a period. Cancelled invoices and receipts are left out; sales is the net of live invoices in the
   * period; outstanding and un-billed challans are as of today and are not limited by the dates.
   */
  async dashboard(query: DashboardQuery): Promise<object> {
    const today = todayIst();
    const from = query.from ?? `${fiscalYearOf(today)}-04-01`;
    const to = query.to ?? today;
    const period = (alias: string, column: string) =>
      new Where().add(`${alias}.company_id = ?`, query.companyId).add(`${alias}.${column} >= ?`, from).add(`${alias}.${column} <= ?`, to);

    const count = async (table: string, alias: string, column: string, extra?: string): Promise<number> => {
      const where = period(alias, column);
      if (extra) where.raw(extra);
      // `table`, `alias`, `column` and `extra` are constants of this method.
      const [row] = await this.dataSource.query(`SELECT count(*)::int AS n FROM ${table} ${alias} ${where.sql}`, where.params);
      return row.n;
    };

    const invoices = await count('invoices', 'i', 'invoice_date', 'i.cancelled_at IS NULL');
    const receipts = await count('receipts', 'r', 'receipt_date', 'r.cancelled_at IS NULL');
    const grns = await count('grns', 'g', 'grn_date');
    const challans = await count('delivery_challans', 'd', 'dc_date');

    const salesWhere = period('i', 'invoice_date').raw('i.cancelled_at IS NULL');
    const [sales] = await this.dataSource.query(`SELECT COALESCE(sum(i.net_amount), 0)::numeric(16,2) AS total FROM invoices i ${salesWhere.sql}`, salesWhere.params);

    const openWhere = new Where().add('i.company_id = ?', query.companyId).raw('i.cancelled_at IS NULL');
    const [outstanding] = await this.dataSource.query(
      `SELECT COALESCE(sum(${BALANCE_SQL}), 0)::numeric(16,2) AS total FROM invoices i ${openWhere.sql}`,
      openWhere.params,
    );

    const unbilledWhere = new Where().add('d.company_id = ?', query.companyId);
    unbilledWhere.raw(`NOT EXISTS (SELECT 1 FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id WHERE il.dc_id = d.id AND i.cancelled_at IS NULL)`);
    const [unbilled] = await this.dataSource.query(`SELECT count(*)::int AS n FROM delivery_challans d ${unbilledWhere.sql}`, unbilledWhere.params);

    return {
      period: { from, to },
      invoices,
      receipts,
      grns,
      challans,
      salesTotal: sales.total,
      outstandingTotal: outstanding.total,
      unbilledChallans: unbilled.n,
    };
  }
}

@ApiTags('reports')
@ApiBearerAuth(BEARER_AUTH)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('tally')
  @CheckAbility('read', 'TallyReport')
  @ApiOperation({ summary: 'Yarn received (customer DC weight, plus excess, minus shortage) against fabric and yarn delivered' })
  tally(@Query() query: TallyQuery) {
    return this.reports.tally(query);
  }

  @Get('outstanding')
  @CheckAbility('read', 'OutstandingReport')
  @ApiOperation({ summary: 'Live invoices that still carry a balance, per customer, with a grand total' })
  outstanding(@Query() query: OutstandingQuery) {
    return this.reports.outstanding(query);
  }
}

@ApiTags('dashboard')
@ApiBearerAuth(BEARER_AUTH)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @CheckAbility('read', 'Dashboard')
  @ApiOperation({ summary: 'Counts and totals for a period (default: this fiscal year to today)' })
  get(@Query() query: DashboardQuery) {
    return this.reports.dashboard(query);
  }
}
