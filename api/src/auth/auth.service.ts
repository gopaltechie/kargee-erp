import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource, type EntityManager } from 'typeorm';
import type { Env } from '../config/env.validation.js';
import type { AppRule } from './ability.service.js';
import { AbilityService } from './ability.service.js';
import type { AuthUser } from './auth.decorators.js';
import { RefreshToken, User } from './entities/auth.entities.js';
import { PasswordService } from './password.service.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface Profile {
  user: AuthUser;
  rules: AppRule[];
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
    private readonly passwords: PasswordService,
    private readonly abilities: AbilityService,
  ) {}

  async login(username: string, password: string): Promise<TokenPair> {
    const user = await this.dataSource
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('lower(user.username) = lower(:username)', { username })
      .getOne();

    // One generic message for unknown user, wrong password and inactive user.
    const passwordOk = await this.passwords.verify(password, user?.passwordHash);
    if (!user || !passwordOk || !user.isActive) throw new UnauthorizedException('Invalid username or password');

    return this.dataSource.transaction((manager) => this.issue(manager, user, randomUUID()));
  }

  /** Spends the refresh token and returns a new pair. Reusing a spent token revokes the whole family. */
  async refresh(presented: string): Promise<TokenPair> {
    const parsed = this.parse(presented);
    // The revocation of a reused token's family must be committed, so the transaction returns a verdict
    // instead of throwing (a throw would roll the revocation back).
    const outcome = await this.dataSource.transaction(async (manager): Promise<TokenPair | 'invalid'> => {
      const row = await manager.getRepository(RefreshToken).findOne({
        where: { id: parsed.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row || !safeEqualHex(row.tokenHash, sha256(parsed.secret))) return 'invalid';
      if (row.revokedAt) {
        await this.revokeFamily(manager, row.familyId);
        return 'invalid';
      }
      if (row.expiresAt.getTime() <= Date.now()) return 'invalid';

      const user = await manager.getRepository(User).findOne({ where: { id: row.userId } });
      if (!user || !user.isActive) return 'invalid';

      const pair = await this.issue(manager, user, row.familyId);
      await manager
        .getRepository(RefreshToken)
        .update({ id: row.id }, { revokedAt: new Date(), replacedBy: this.parse(pair.refreshToken).id });
      return pair;
    });
    if (outcome === 'invalid') throw new UnauthorizedException('Invalid refresh token');
    return outcome;
  }

  async logout(presented: string): Promise<void> {
    const parsed = (() => {
      try {
        return this.parse(presented);
      } catch {
        return undefined;
      }
    })();
    if (!parsed) return;
    await this.dataSource.transaction(async (manager) => {
      const row = await manager.getRepository(RefreshToken).findOne({ where: { id: parsed.id } });
      if (row && safeEqualHex(row.tokenHash, sha256(parsed.secret))) await this.revokeFamily(manager, row.familyId);
    });
  }

  async profile(user: AuthUser): Promise<Profile> {
    return { user, rules: await this.abilities.rulesForUser(user.id) };
  }

  /** Signs out everywhere: stale access tokens stop working and every refresh token is revoked. */
  async revokeAllSessions(manager: EntityManager, userId: number): Promise<void> {
    await manager.query('UPDATE users SET token_version = token_version + 1, updated_at = now() WHERE id = $1', [userId]);
    await manager.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  }

  private async issue(manager: EntityManager, user: User, familyId: string): Promise<TokenPair> {
    const ttlSeconds = this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    const accessToken = await this.jwt.signAsync(
      { sub: String(user.id), tv: user.tokenVersion },
      {
        algorithm: 'HS256',
        expiresIn: ttlSeconds,
        issuer: this.config.get('JWT_ISSUER', { infer: true }),
        audience: this.config.get('JWT_AUDIENCE', { infer: true }),
      },
    );

    const id = randomUUID();
    const secret = randomBytes(32).toString('base64url');
    const days = this.config.get('JWT_REFRESH_TTL_DAYS', { infer: true });
    await manager.getRepository(RefreshToken).insert({
      id,
      userId: user.id,
      familyId,
      tokenHash: sha256(secret),
      expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    });
    return { accessToken, refreshToken: `${id}.${secret}`, expiresIn: ttlSeconds };
  }

  private parse(token: string): { id: string; secret: string } {
    const [id, secret, extra] = token.split('.');
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!id || !secret || extra !== undefined || !uuid.test(id)) throw new UnauthorizedException('Invalid refresh token');
    return { id, secret };
  }

  private async revokeFamily(manager: EntityManager, familyId: string): Promise<void> {
    await manager.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1', [familyId]);
  }
}
