import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { BEARER_AUTH } from '../app.constants.js';
import { type AuthUser, CheckAbility, CurrentUser } from '../auth/auth.decorators.js';
import { NotFoundError } from '../common/errors/domain-error.js';
import { DOC_TYPES, type DocType } from './numbering.format.js';
import { NumberingService } from './numbering.service.js';

/** Letters, digits and ordinary punctuation, the `{FY}` / `{FY4}` tokens included. No control characters. */
const SERIES_TEXT = /^[\x20-\x7E]*$/;

export class CompanyQuery {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  companyId!: number;
}

export class SeriesSettingsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  companyId!: number;

  @IsString()
  @MaxLength(30)
  @Matches(SERIES_TEXT, { message: 'must contain printable characters only' })
  prefix!: string;

  @IsString()
  @MaxLength(30)
  @Matches(SERIES_TEXT, { message: 'must contain printable characters only' })
  suffix!: string;

  @IsInt()
  @Min(1)
  @Max(8)
  digits!: number;

  @IsBoolean()
  restartYearly!: boolean;

  @IsInt()
  @Min(1)
  startValue!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ResetSeriesDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  companyId!: number;

  @IsInt()
  @Min(1)
  @Max(99_999_999)
  nextNumber!: number;

  /** Fiscal year to reset when "restart every fiscal year" is on, given as its starting year (2026 = 2026-27). */
  @IsOptional()
  @IsInt()
  @Min(2000)
  @Max(2200)
  fiscalYear?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

function parseDocType(value: string): DocType {
  if (!(DOC_TYPES as readonly string[]).includes(value)) {
    throw new NotFoundError('DOC_TYPE_NOT_FOUND', `Unknown document type "${value}"`);
  }
  return value as DocType;
}

@ApiTags('numbering')
@ApiBearerAuth(BEARER_AUTH)
@Controller('numbering')
export class NumberingController {
  constructor(private readonly numbering: NumberingService) {}

  @Get()
  @CheckAbility('read', 'Numbering')
  @ApiOperation({ summary: 'The numbering series of a company, one per document type, with a live preview' })
  list(@Query() query: CompanyQuery) {
    return this.numbering.list(query.companyId);
  }

  @Get('log')
  @CheckAbility('read', 'Numbering')
  @ApiOperation({ summary: 'Who changed or reset which series, and when' })
  history(@Query() query: CompanyQuery) {
    return this.numbering.history(query.companyId);
  }

  @Put(':docType')
  @CheckAbility('update', 'Numbering')
  @ApiParam({ name: 'docType', enum: DOC_TYPES })
  @ApiOperation({ summary: 'Change prefix, suffix, digits and restart rule. Affects only documents created afterwards.' })
  update(@Param('docType') docType: string, @Body() dto: SeriesSettingsDto, @CurrentUser() user: AuthUser) {
    const { companyId, reason, ...settings } = dto;
    return this.numbering.update(companyId, parseDocType(docType), settings, reason ?? '', user.id);
  }

  @Post(':docType/reset')
  @HttpCode(200)
  @CheckAbility('reset', 'Numbering')
  @ApiParam({ name: 'docType', enum: DOC_TYPES })
  @ApiOperation({ summary: 'Set the next number. Numbers already used are skipped, never duplicated.' })
  reset(@Param('docType') docType: string, @Body() dto: ResetSeriesDto, @CurrentUser() user: AuthUser) {
    return this.numbering.reset(dto.companyId, parseDocType(docType), dto.nextNumber, dto.fiscalYear, dto.reason ?? '', user.id);
  }
}
