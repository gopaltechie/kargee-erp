import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.validation.js';
import { AbilityService } from './ability.service.js';
import { AuthController } from './auth.controller.js';
import { AbilityGuard, JwtAuthGuard } from './auth.guards.js';
import { AuthService } from './auth.service.js';
import { Permission, RefreshToken, Role, User } from './entities/auth.entities.js';
import { PasswordService } from './password.service.js';

/**
 * Sign-in (JWT access token + rotating refresh token) and permissions (CASL rules stored in the database).
 * The two global guards run in order: JwtAuthGuard authenticates, AbilityGuard authorises. A route that
 * declares neither `@Public()`, `@AnySignedInUser()` nor `@CheckAbility()` is denied.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([User, Role, Permission, RefreshToken]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: { algorithm: 'HS256' as const },
        verifyOptions: { algorithms: ['HS256' as const] },
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        { ttl: 60_000, limit: config.get('AUTH_RATE_LIMIT_PER_MINUTE', { infer: true }) },
      ],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    AbilityService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: AbilityGuard },
  ],
  exports: [AuthService, PasswordService, AbilityService, JwtModule],
})
export class AuthModule {}
