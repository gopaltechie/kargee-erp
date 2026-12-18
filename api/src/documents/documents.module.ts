import { Module } from '@nestjs/common';
import { NumberingModule } from '../numbering/numbering.module.js';
import { ChallansController, ChallansService } from './challans.js';
import { ContractsController, ContractsService } from './contracts.js';
import { CostSheetsController, CostSheetsService } from './cost-efficiency.js';
import { GrnsController, GrnsService } from './grns.js';
import { InvoicesController, InvoicesService } from './invoices.js';
import { PurchaseOrdersController, PurchaseOrdersService } from './purchase-orders.js';
import { QuotesController, QuotesService } from './quotes.js';
import { ReceiptsController, ReceiptsService } from './receipts.js';

@Module({
  imports: [NumberingModule],
  controllers: [
    QuotesController,
    ContractsController,
    GrnsController,
    ChallansController,
    InvoicesController,
    ReceiptsController,
    PurchaseOrdersController,
    CostSheetsController,
  ],
  providers: [QuotesService, ContractsService, GrnsService, ChallansService, InvoicesService, ReceiptsService, PurchaseOrdersService, CostSheetsService],
})
export class DocumentsModule {}
