import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { BEARER_AUTH } from '../../app.constants.js';
import { CheckAbility } from '../../auth/auth.decorators.js';
import { CustomerDto, CustomerListQuery, CustomerResponse } from './customers.dto.js';
import { CustomersService } from './customers.service.js';

@ApiTags('customers')
@ApiBearerAuth(BEARER_AUTH)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @CheckAbility('read', 'Customer')
  @ApiOperation({ summary: 'List customers' })
  list(@Query() query: CustomerListQuery) {
    return this.customers.list(query);
  }

  @Get(':id')
  @CheckAbility('read', 'Customer')
  @ApiOkResponse({ type: CustomerResponse })
  get(@Param('id', ParseIntPipe) id: number) {
    return this.customers.get(id);
  }

  @Post()
  @CheckAbility('create', 'Customer')
  @ApiResponse({ status: 409, description: 'A customer with this name already exists' })
  create(@Body() dto: CustomerDto) {
    return this.customers.create(dto);
  }

  @Put(':id')
  @CheckAbility('update', 'Customer')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: CustomerDto) {
    return this.customers.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Customer')
  @ApiResponse({ status: 409, description: 'Used in documents and cannot be deleted' })
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.customers.remove(id);
  }
}
