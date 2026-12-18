import { Module } from '@nestjs/common';
import { CompaniesController } from './companies/companies.controller.js';
import { CompaniesService } from './companies/companies.service.js';
import { CustomersController } from './customers/customers.controller.js';
import { CustomersService } from './customers/customers.service.js';
import { LookupsController, LookupsService } from './lookups/lookups.js';
import { MachinesController, MachinesService } from './machines/machines.js';
import { SuppliersController, SuppliersService } from './suppliers/suppliers.js';

@Module({
  controllers: [CustomersController, CompaniesController, MachinesController, SuppliersController, LookupsController],
  providers: [CustomersService, CompaniesService, MachinesService, SuppliersService, LookupsService],
  exports: [LookupsService],
})
export class MastersModule {}
