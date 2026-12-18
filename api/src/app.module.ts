import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AccessModule } from './access/access.module.js';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv } from './config/env.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { HealthModule } from './health/health.module.js';
import { MastersModule } from './masters/masters.module.js';
import { NumberingModule } from './numbering/numbering.module.js';
import { ReportsModule } from './reports/reports.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Telemetry stays off until OBSERVE_APP_KEY is set in the real environment (the owner links it; see PROJECT.md).
    ObserveModule.forRoot({
      enabled: Boolean(process.env.OBSERVE_APP_KEY),
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'api',
      http: { ignore: ['/health/live', '/health/ready'] },
    }),
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    DatabaseModule,
    AuthModule,
    AccessModule,
    MastersModule,
    NumberingModule,
    DocumentsModule,
    ReportsModule,
    HealthModule,
  ],
})
export class AppModule {}
