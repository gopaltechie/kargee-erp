import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';
import { DataSource } from 'typeorm';
import { BEARER_AUTH } from '../../app.constants.js';
import { CheckAbility } from '../../auth/auth.decorators.js';
import { deleteUnlessReferenced } from '../../common/db-errors.js';
import { OptionalText, RequiredText } from '../../common/dto.js';
import { NotFoundError } from '../../common/errors/domain-error.js';
import { likePattern, offsetOf, type Page, PageQuery, pageOf } from '../../common/pagination.js';

export class MachineDto {
  /** Machine names may repeat. */
  @RequiredText(100)
  name!: string;

  @OptionalText(100)
  make?: string | null;

  @OptionalText(100)
  serial?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  serviceDate?: string | null;

  @OptionalText(1000)
  remarks?: string | null;
}

export class MachineResponse extends MachineDto {
  id!: number;
}

const COLUMNS = `id, name, make, serial, to_char(service_date, 'YYYY-MM-DD') AS "serviceDate", remarks`;

@Injectable()
export class MachinesService {
  constructor(private readonly dataSource: DataSource) {}

  async list(query: PageQuery): Promise<Page<MachineResponse>> {
    const where = query.q ? `WHERE name ILIKE $1 ESCAPE '\\' OR make ILIKE $1 ESCAPE '\\' OR serial ILIKE $1 ESCAPE '\\'` : '';
    const params = query.q ? [likePattern(query.q)] : [];
    const [{ count }] = await this.dataSource.query(`SELECT count(*)::int AS count FROM machines ${where}`, params);
    const items = await this.dataSource.query(
      `SELECT ${COLUMNS} FROM machines ${where} ORDER BY lower(name), id LIMIT ${query.pageSize} OFFSET ${offsetOf(query)}`,
      params,
    );
    return pageOf(items, count, query);
  }

  async get(id: number): Promise<MachineResponse> {
    const [row] = await this.dataSource.query(`SELECT ${COLUMNS} FROM machines WHERE id = $1`, [id]);
    if (!row) throw new NotFoundError('MACHINE_NOT_FOUND', `Machine ${id} not found`);
    return row;
  }

  async create(dto: MachineDto): Promise<MachineResponse> {
    const [{ id }] = await this.dataSource.query(
      'INSERT INTO machines (name, make, serial, service_date, remarks) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [dto.name, dto.make ?? null, dto.serial ?? null, dto.serviceDate ?? null, dto.remarks ?? null],
    );
    return this.get(id);
  }

  async update(id: number, dto: MachineDto): Promise<MachineResponse> {
    const rows = await this.dataSource.query(
      'UPDATE machines SET name=$2, make=$3, serial=$4, service_date=$5, remarks=$6, updated_at=now() WHERE id=$1 RETURNING id',
      [id, dto.name, dto.make ?? null, dto.serial ?? null, dto.serviceDate ?? null, dto.remarks ?? null],
    );
    if (rows.length === 0) throw new NotFoundError('MACHINE_NOT_FOUND', `Machine ${id} not found`);
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    await deleteUnlessReferenced(() => this.dataSource.query('DELETE FROM machines WHERE id = $1', [id]), 'machine');
  }
}

@ApiTags('machines')
@ApiBearerAuth(BEARER_AUTH)
@Controller('machines')
export class MachinesController {
  constructor(private readonly machines: MachinesService) {}

  @Get()
  @CheckAbility('read', 'Machine')
  @ApiOperation({ summary: 'List machines' })
  list(@Query() query: PageQuery) {
    return this.machines.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Machine')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.machines.get(id);
  }

  @Post()
  @CheckAbility('create', 'Machine')
  create(@Body() dto: MachineDto) {
    return this.machines.create(dto);
  }

  @Put(':id')
  @CheckAbility('update', 'Machine')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: MachineDto) {
    return this.machines.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Machine')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.machines.remove(id);
  }
}
