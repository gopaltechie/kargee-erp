import 'reflect-metadata';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

function toBoolean(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const normalised = value.trim().toLowerCase();
  if (normalised === 'true' || normalised === '1') return true;
  if (normalised === 'false' || normalised === '0') return false;
  return value;
}

/** The settings the migration CLI needs. The app's `Env` extends it. */
export class DbEnv {
  @IsString()
  @MinLength(1)
  DB_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  DB_PORT: number = 5432;

  @IsString()
  @MinLength(1)
  DB_NAME!: string;

  @IsString()
  @MinLength(1)
  DB_USER!: string;

  @IsString()
  @MinLength(1)
  DB_PASSWORD!: string;

  @Transform(({ obj, key }) => toBoolean((obj as Record<string, unknown>)[key]))
  @IsBoolean()
  DB_SSL: boolean = false;
}

/** Every environment variable the API reads. Validated once at start-up; the app refuses to boot if any is invalid. */
export class Env extends DbEnv {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  /** HS256 signing key. At least 32 characters; generate with `openssl rand -base64 32`. */
  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(3600)
  JWT_ACCESS_TTL_SECONDS: number = 900;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  JWT_REFRESH_TTL_DAYS: number = 14;

  @IsString()
  @MinLength(1)
  JWT_ISSUER: string = 'kargee-erp';

  @IsString()
  @MinLength(1)
  JWT_AUDIENCE: string = 'kargee-erp-web';

  /** Sign-in and refresh attempts allowed per minute from one address. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  AUTH_RATE_LIMIT_PER_MINUTE: number = 10;

  /** Comma-separated list of browser origins allowed by CORS. Empty means CORS is off. */
  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  /** Serve Swagger UI at /docs. Defaults to on outside production. */
  @IsOptional()
  @Transform(({ obj, key }) => toBoolean((obj as Record<string, unknown>)[key]))
  @IsBoolean()
  SWAGGER_ENABLED?: boolean;
}

function validateAs<T extends object>(type: new () => T, raw: Record<string, unknown>): T {
  const env = plainToInstance(type, raw, { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false });
  if (errors.length > 0) {
    const problems = errors
      .map((error) => `${error.property}: ${Object.values(error.constraints ?? {}).join(', ')}`)
      .join('; ');
    throw new Error(`Invalid environment: ${problems}`);
  }
  return env;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  return validateAs(Env, raw);
}

export function validateDbEnv(raw: Record<string, unknown>): DbEnv {
  return validateAs(DbEnv, raw);
}
