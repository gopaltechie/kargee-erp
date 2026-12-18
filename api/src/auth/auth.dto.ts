import { IsString, MaxLength, MinLength } from 'class-validator';
import type { AppRule } from './ability.service.js';

export class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class RefreshDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  refreshToken!: string;
}

export class TokenPairResponse {
  accessToken!: string;
  refreshToken!: string;
  /** Access-token lifetime in seconds. */
  expiresIn!: number;
}

export class AuthUserResponse {
  id!: number;
  username!: string;
  name!: string;
}

export class ProfileResponse {
  user!: AuthUserResponse;
  /** CASL rules; the UI builds the same ability from them. */
  rules!: AppRule[];
}
