import {
  Body,
  Controller,
  Get,
  Injectable,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { DataSource } from 'typeorm';
import { BEARER_AUTH } from '../../app.constants.js';
import { CheckAbility } from '../../auth/auth.decorators.js';
import { RequiredText } from '../../common/dto.js';
import { NotFoundError, RuleViolationError } from '../../common/errors/domain-error.js';
import { likePattern } from '../../common/pagination.js';

/** The dropdown lists. Stored as one table, `lookup_options`, keyed by kind. */
export const LOOKUP_KINDS = ['style', 'count', 'color', 'dia', 'gsm', 'hsn', 'particulars', 'prepared_by'] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

const MAX_OPTIONS = 1000;

export class LookupOptionDto {
  @RequiredText(150)
  name!: string;
}

export class LookupQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class LookupOption {
  id!: number;
  name!: string;
}

function parseKind(kind: string): LookupKind {
  if (!(LOOKUP_KINDS as readonly string[]).includes(kind)) {
    throw new NotFoundError('LOOKUP_NOT_FOUND', `Unknown list "${kind}"`);
  }
  return kind as LookupKind;
}

@Injectable()
export class LookupsService {
  constructor(private readonly dataSource: DataSource) {}

  list(kind: string, query: LookupQuery): Promise<LookupOption[]> {
    const parsed = parseKind(kind);
    const params: unknown[] = [parsed];
    let where = 'kind = $1';
    if (query.q) {
      params.push(likePattern(query.q));
      where += ` AND name ILIKE $2 ESCAPE '\\'`;
    }
    return this.dataSource.query(`SELECT id, name FROM lookup_options WHERE ${where} ORDER BY lower(name) LIMIT ${MAX_OPTIONS}`, params);
  }

  /** Adds an option, or returns the existing one when the name matches ignoring case and spacing. */
  async add(kind: string, name: string): Promise<{ option: LookupOption; created: boolean }> {
    const parsed = parseKind(kind);
    const cleaned = name.replace(/\s+/g, ' ').trim();
    if (cleaned === '') throw new RuleViolationError('LOOKUP_EMPTY', 'Name must not be empty');

    const inserted: LookupOption[] = await this.dataSource.query(
      `INSERT INTO lookup_options (kind, name) VALUES ($1, $2) ON CONFLICT (kind, lower(btrim(name))) DO NOTHING RETURNING id, name`,
      [parsed, cleaned],
    );
    if (inserted.length > 0) return { option: inserted[0]!, created: true };
    const [existing]: LookupOption[] = await this.dataSource.query(
      'SELECT id, name FROM lookup_options WHERE kind = $1 AND lower(btrim(name)) = lower($2)',
      [parsed, cleaned],
    );
    return { option: existing!, created: false };
  }
}

@ApiTags('lookups')
@ApiBearerAuth(BEARER_AUTH)
@Controller('lookups')
export class LookupsController {
  constructor(private readonly lookups: LookupsService) {}

  @Get(':kind')
  @CheckAbility('read', 'Lookup')
  @ApiParam({ name: 'kind', enum: LOOKUP_KINDS })
  @ApiOperation({ summary: 'Options of one dropdown list' })
  list(@Param('kind') kind: string, @Query() query: LookupQuery) {
    return this.lookups.list(kind, query);
  }

  @Post(':kind')
  @CheckAbility('create', 'Lookup')
  @ApiParam({ name: 'kind', enum: LOOKUP_KINDS })
  @ApiOperation({ summary: 'Add an option. 201 when created, 200 with the existing option when the name is already there.' })
  async add(@Param('kind') kind: string, @Body() dto: LookupOptionDto, @Res({ passthrough: true }) response: Response) {
    const { option, created } = await this.lookups.add(kind, dto.name);
    response.status(created ? 201 : 200);
    return option;
  }
}
