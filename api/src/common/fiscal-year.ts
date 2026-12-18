/** The financial year starts on 1 April. It is identified by the calendar year it starts in (2026 = 2026-27). */
export function fiscalYearOf(isoDate: string): number {
  const [year, month] = isoDate.split('-').map(Number);
  if (!year || !month) throw new Error(`Not an ISO date: ${isoDate}`);
  return month < 4 ? year - 1 : year;
}

/** `26-27` */
export function fiscalYearShort(fiscalYear: number): string {
  return `${String(fiscalYear % 100).padStart(2, '0')}-${String((fiscalYear + 1) % 100).padStart(2, '0')}`;
}

/** `2026-27` */
export function fiscalYearLong(fiscalYear: number): string {
  return `${fiscalYear}-${String((fiscalYear + 1) % 100).padStart(2, '0')}`;
}

/** Today's date as `YYYY-MM-DD` in India Standard Time, the unit's business calendar. */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
