import { Module } from '@nestjs/common';
import { DashboardController, ReportsController, ReportsService } from './reports.js';

@Module({
  controllers: [ReportsController, DashboardController],
  providers: [ReportsService],
})
export class ReportsModule {}
