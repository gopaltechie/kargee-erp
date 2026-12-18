import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BEARER_AUTH } from '../../app.constants.js';
import { CheckAbility } from '../../auth/auth.decorators.js';
import { PageQuery } from '../../common/pagination.js';
import { CompanyDto, CompanyResponse } from './companies.dto.js';
import { CompaniesService } from './companies.service.js';

@ApiTags('companies')
@ApiBearerAuth(BEARER_AUTH)
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @CheckAbility('read', 'Company')
  @ApiOperation({ summary: 'List internal companies' })
  list(@Query() query: PageQuery) {
    return this.companies.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Company')
  @ApiOkResponse({ type: CompanyResponse })
  get(@Param('id', ParseIntPipe) id: number) {
    return this.companies.get(id);
  }

  @Post()
  @CheckAbility('create', 'Company')
  create(@Body() dto: CompanyDto) {
    return this.companies.create(dto);
  }

  @Put(':id')
  @CheckAbility('update', 'Company')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: CompanyDto) {
    return this.companies.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Company')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.companies.remove(id);
  }
}
