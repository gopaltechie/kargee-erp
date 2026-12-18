import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { NotFoundError, RuleViolationError } from '../common/errors/domain-error.js';
import { fiscalYearOf, todayIst } from '../common/fiscal-year.js';
import {
  DOC_TYPES,
  type DocType,
  formatNumber,
  invoiceFormatProblem,
  SERIES_DEFAULTS,
  type SeriesSettings,
} from './numbering.format.js';

export interface SeriesView extends SeriesSettings {
  docType: DocType;
  /** The counter value the next saved document receives in the current period (before skipping used numbers). */
  nextValue: number;
  /** What the next document would be called today. */
  preview: string;
  /** Fiscal year the preview is for. */
  fiscalYear: number;
}

export interface ResetResult {
  docType: DocType;
  period: number;
  nextValue: number;
  /** First number that is actually free at or after `nextValue`. */
  effectiveNextValue: number;
  /** How many already-used numbers lie between `nextValue` and the first free one. */
  skippedUsed: number;
  preview: string;
}

export interface NumberingLogEntry {
  id: number;
  docType: DocType;
  action: 'settings' | 'reset';
  period: number | null;
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  reason: string;
  changedBy: string;
  changedAt: string;
}

const MAX_SKIP = 5000;

interface SeriesRow {
  prefix: string;
  suffix: string;
  digits: number;
  restart_yearly: boolean;
  start_value: number;
}

const toSettings = (row: SeriesRow): SeriesSettings => ({
  prefix: row.prefix,
  suffix: row.suffix,
  digits: row.digits,
  restartYearly: row.restart_yearly,
  startValue: row.start_value,
});

/**
 * Document numbering: one series per company and document type, user-defined prefix and suffix, a resettable
 * counter that can restart each fiscal year. Numbers are allocated inside the document's own transaction, so a
 * failed save never uses one up and two people saving at once never receive the same one.
 */
@Injectable()
export class NumberingService {
  constructor(private readonly dataSource: DataSource) {}

  async list(companyId: number): Promise<SeriesView[]> {
    await this.requireCompany(this.dataSource.manager, companyId);
    const views: SeriesView[] = [];
    for (const docType of DOC_TYPES) {
      views.push(await this.view(this.dataSource.manager, companyId, docType));
    }
    return views;
  }

  async update(companyId: number, docType: DocType, settings: SeriesSettings, reason: string, userId: number): Promise<SeriesView> {
    if (docType === 'invoice') {
      const problem = invoiceFormatProblem(settings);
      if (problem) throw new RuleViolationError('INVALID_INVOICE_NUMBER_FORMAT', problem);
    }
    await this.dataSource.transaction(async (manager) => {
      await this.requireCompany(manager, companyId);
      const before = await this.ensureSeries(manager, companyId, docType);
      await manager.query(
        `UPDATE numbering_series SET prefix=$3, suffix=$4, digits=$5, restart_yearly=$6, start_value=$7, updated_at=now()
          WHERE company_id=$1 AND doc_type=$2`,
        [companyId, docType, settings.prefix, settings.suffix, settings.digits, settings.restartYearly, settings.startValue],
      );
      await this.log(manager, companyId, docType, 'settings', null, before, settings, reason, userId);
    });
    return this.view(this.dataSource.manager, companyId, docType);
  }

  /** Sets the counter. With "restart every fiscal year" on it applies to one fiscal year (default: the current one). */
  async reset(
    companyId: number,
    docType: DocType,
    nextValue: number,
    fiscalYear: number | undefined,
    reason: string,
    userId: number,
  ): Promise<ResetResult> {
    return this.dataSource.transaction(async (manager) => {
      await this.requireCompany(manager, companyId);
      const settings = await this.ensureSeries(manager, companyId, docType);
      const targetYear = fiscalYear ?? fiscalYearOf(todayIst());
      const period = settings.restartYearly ? targetYear : 0;

      const [existing] = await manager.query(
        'SELECT next_value FROM numbering_counters WHERE company_id=$1 AND doc_type=$2 AND period=$3 FOR UPDATE',
        [companyId, docType, period],
      );
      const previous: number = existing?.next_value ?? settings.startValue;
      await manager.query(
        `INSERT INTO numbering_counters (company_id, doc_type, period, next_value) VALUES ($1,$2,$3,$4)
         ON CONFLICT (company_id, doc_type, period) DO UPDATE SET next_value = EXCLUDED.next_value`,
        [companyId, docType, period, nextValue],
      );
      await this.log(manager, companyId, docType, 'reset', period, { nextValue: previous }, { nextValue }, reason, userId);

      const { effective, skipped } = await this.firstFree(manager, companyId, docType, settings, nextValue, targetYear);
      return {
        docType,
        period,
        nextValue,
        effectiveNextValue: effective,
        skippedUsed: skipped,
        preview: formatNumber(settings, effective, targetYear),
      };
    });
  }

  /** Allocates the next free number for a document dated `isoDate`. Must run inside the document's transaction. */
  async allocate(manager: EntityManager, companyId: number, docType: DocType, isoDate: string): Promise<string> {
    const settings = await this.ensureSeries(manager, companyId, docType);
    const fiscalYear = fiscalYearOf(isoDate);
    const period = settings.restartYearly ? fiscalYear : 0;
    const table = SERIES_DEFAULTS[docType].table;

    for (let attempt = 0; attempt < MAX_SKIP; attempt += 1) {
      // The upsert takes a row lock, so concurrent saves of the same series queue up and each gets its own value.
      const [{ allocated }] = await manager.query(
        `INSERT INTO numbering_counters (company_id, doc_type, period, next_value) VALUES ($1,$2,$3,$4 + 1)
         ON CONFLICT (company_id, doc_type, period) DO UPDATE SET next_value = numbering_counters.next_value + 1
         RETURNING next_value - 1 AS allocated`,
        [companyId, docType, period, settings.startValue],
      );
      const number = formatNumber(settings, allocated, fiscalYear);
      if (!(await this.isUsed(manager, table, companyId, fiscalYear, number))) return number;
    }
    throw new RuleViolationError('NUMBERING_EXHAUSTED', 'Could not find a free document number; check the numbering settings');
  }

  async history(companyId: number): Promise<NumberingLogEntry[]> {
    return this.dataSource.query(
      `SELECT l.id, l.doc_type AS "docType", l.action, l.period, l.old_values AS "oldValues", l.new_values AS "newValues",
              l.reason, u.name AS "changedBy", to_char(l.changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "changedAt"
         FROM numbering_log l JOIN users u ON u.id = l.changed_by
        WHERE l.company_id = $1 ORDER BY l.id DESC LIMIT 100`,
      [companyId],
    );
  }

  // ------------------------------------------------------------------ internals

  private async view(manager: EntityManager, companyId: number, docType: DocType): Promise<SeriesView> {
    const settings = await this.ensureSeries(manager, companyId, docType);
    const fiscalYear = fiscalYearOf(todayIst());
    const period = settings.restartYearly ? fiscalYear : 0;
    const [counter] = await manager.query(
      'SELECT next_value FROM numbering_counters WHERE company_id=$1 AND doc_type=$2 AND period=$3',
      [companyId, docType, period],
    );
    const nextValue: number = counter?.next_value ?? settings.startValue;
    const { effective } = await this.firstFree(manager, companyId, docType, settings, nextValue, fiscalYear);
    return { docType, ...settings, nextValue, preview: formatNumber(settings, effective, fiscalYear), fiscalYear };
  }

  private async firstFree(
    manager: EntityManager,
    companyId: number,
    docType: DocType,
    settings: SeriesSettings,
    from: number,
    fiscalYear: number,
  ): Promise<{ effective: number; skipped: number }> {
    const table = SERIES_DEFAULTS[docType].table;
    let candidate = from;
    while (candidate - from < MAX_SKIP && (await this.isUsed(manager, table, companyId, fiscalYear, formatNumber(settings, candidate, fiscalYear)))) {
      candidate += 1;
    }
    return { effective: candidate, skipped: candidate - from };
  }

  private async isUsed(manager: EntityManager, table: string, companyId: number, fiscalYear: number, number: string): Promise<boolean> {
    // `table` comes from the SERIES_DEFAULTS constant, never from a request.
    const rows = await manager.query(`SELECT 1 FROM ${table} WHERE company_id=$1 AND fiscal_year=$2 AND number=$3 LIMIT 1`, [
      companyId,
      fiscalYear,
      number,
    ]);
    return rows.length > 0;
  }

  private async ensureSeries(manager: EntityManager, companyId: number, docType: DocType): Promise<SeriesSettings> {
    const defaults = SERIES_DEFAULTS[docType];
    await manager.query(
      `INSERT INTO numbering_series (company_id, doc_type, prefix, suffix, digits, restart_yearly, start_value)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (company_id, doc_type) DO NOTHING`,
      [companyId, docType, defaults.prefix, defaults.suffix, defaults.digits, defaults.restartYearly, defaults.startValue],
    );
    const [row]: SeriesRow[] = await manager.query(
      'SELECT prefix, suffix, digits, restart_yearly, start_value FROM numbering_series WHERE company_id=$1 AND doc_type=$2',
      [companyId, docType],
    );
    return toSettings(row!);
  }

  private async requireCompany(manager: EntityManager, companyId: number): Promise<void> {
    const rows = await manager.query('SELECT 1 FROM companies WHERE id = $1', [companyId]);
    if (rows.length === 0) throw new NotFoundError('COMPANY_NOT_FOUND', `Company ${companyId} not found`);
  }

  private async log(
    manager: EntityManager,
    companyId: number,
    docType: DocType,
    action: 'settings' | 'reset',
    period: number | null,
    oldValues: object,
    newValues: object,
    reason: string,
    userId: number,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO numbering_log (company_id, doc_type, action, period, old_values, new_values, reason, changed_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [companyId, docType, action, period, JSON.stringify(oldValues), JSON.stringify(newValues), reason, userId],
    );
  }
}
