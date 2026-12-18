import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import type { Env } from '../config/env.validation.js';
import { AbilityService } from './ability.service.js';
import {
  ANY_SIGNED_IN_KEY,
  type AuthenticatedRequest,
  CHECK_ABILITY_KEY,
  IS_PUBLIC_KEY,
} from './auth.decorators.js';

interface AccessTokenClaims {
  sub: string;
  tv: number;
}

function bearerToken(header: string | undefined): string | undefined {
  const [scheme, token] = (header ?? '').split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : undefined;
}

/** Global guard 1: every route needs a valid access token unless it is marked `@Public()`. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException('Sign in required');

    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        algorithms: ['HS256'],
        issuer: this.config.get('JWT_ISSUER', { infer: true }),
        audience: this.config.get('JWT_AUDIENCE', { infer: true }),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // Load the user on every request so deactivation, password resets and role changes take effect at once.
    const [user] = await this.dataSource.query<
      Array<{ id: number; username: string; name: string; is_active: boolean; token_version: number }>
    >('SELECT id, username, name, is_active, token_version FROM users WHERE id = $1', [Number(claims.sub)]);
    if (!user || !user.is_active || user.token_version !== claims.tv) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    request.user = { id: user.id, username: user.username, name: user.name };
    return true;
  }
}

/** Global guard 2 (runs after JwtAuthGuard): the route must declare what it needs. Undeclared routes are denied. */
@Injectable()
export class AbilityGuard implements CanActivate {
  private readonly logger = new Logger(AbilityGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly abilities: AbilityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException('Sign in required');

    const required = this.reflector.getAllAndOverride<[string, string] | undefined>(CHECK_ABILITY_KEY, targets);
    const anySignedIn = this.reflector.getAllAndOverride<boolean>(ANY_SIGNED_IN_KEY, targets);
    if (!required && !anySignedIn) {
      this.logger.warn(`Route ${context.getClass().name}.${context.getHandler().name} declares no access rule; denied`);
      throw new ForbiddenException('Access restricted');
    }

    const ability = await this.abilities.abilityForUser(request.user.id);
    request.ability = ability;
    if (required && !ability.can(required[0], required[1])) throw new ForbiddenException('Access restricted');
    return true;
  }
}
