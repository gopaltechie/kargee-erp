import { IsBoolean, IsOptional } from 'class-validator';
import type { EntityManager } from 'typeorm';
import { formatScaled, parseScaled, sum } from './decimal.js';
import { assertLookups, OptionalDecimalField, OptionalId, Problems, RequiredId } from './shared.js';

/** A line of a quote or a contract: what is knitted, and optionally how much and at what rate. */
export class StyledLineDto {
  @RequiredId()
  styleId!: number;

  @OptionalId()
  countId?: number | null;

  @OptionalId()
  diaId?: number | null;

  @OptionalId()
  gsmId?: number | null;

  /** A sample line carries no weight or rate and is left out of every total. */
  @IsOptional()
  @IsBoolean()
  isSample?: boolean;

  @OptionalDecimalField(3)
  weight?: string | null;

  @OptionalDecimalField(2)
  rate?: string | null;
}

/** Weight must be above zero and rate zero or more, when given on a normal (not sample) line. */
export function checkStyledLines(lines: StyledLineDto[], problems: Problems): void {
  if (lines.length === 0) problems.add('lines', 'Add at least one line');
  lines.forEach((line, index) => {
    if (line.isSample) return;
    if (line.weight != null && parseScaled(line.weight, 3) <= 0n) problems.add(`lines.${index}.weight`, 'must be greater than zero');
  });
}

/** Stored values of a line: a sample line keeps no weight or rate. */
export function storedWeightAndRate(line: StyledLineDto): { weight: string | null; rate: string | null } {
  return line.isSample ? { weight: null, rate: null } : { weight: line.weight ?? null, rate: line.rate ?? null };
}

/** Sum of the weights of the normal lines, as 3-place text. */
export function totalStyledWeight(lines: StyledLineDto[]): string {
  return formatScaled(
    sum(lines.filter((line) => !line.isSample && line.weight != null).map((line) => parseScaled(line.weight!, 3))),
    3,
  );
}

export function assertStyledLookups(manager: EntityManager, lines: StyledLineDto[]): Promise<void> {
  return assertLookups(
    manager,
    lines.flatMap((line, index) => [
      { id: line.styleId, kind: 'style' as const, field: `lines.${index}.styleId` },
      { id: line.countId, kind: 'count' as const, field: `lines.${index}.countId` },
      { id: line.diaId, kind: 'dia' as const, field: `lines.${index}.diaId` },
      { id: line.gsmId, kind: 'gsm' as const, field: `lines.${index}.gsmId` },
    ]),
  );
}

/** The columns every styled line is read back with, joined to the option names. */
export const STYLED_LINE_SELECT = `
  l.id, l.line_no AS "lineNo", l.style_id AS "styleId", st.name AS style,
  l.count_id AS "countId", ct.name AS count, l.dia_id AS "diaId", dia.name AS dia, l.gsm_id AS "gsmId", gsm.name AS gsm,
  l.is_sample AS "isSample", l.weight, l.rate`;

export function styledLineJoins(table: string): string {
  return `${table} l
    JOIN lookup_options st ON st.id = l.style_id
    LEFT JOIN lookup_options ct ON ct.id = l.count_id
    LEFT JOIN lookup_options dia ON dia.id = l.dia_id
    LEFT JOIN lookup_options gsm ON gsm.id = l.gsm_id`;
}
