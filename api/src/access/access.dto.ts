import { ArrayUnique, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { MIN_PASSWORD_LENGTH } from '../auth/password.service.js';

const USERNAME = /^[A-Za-z0-9._-]+$/;

export class CreateUserDto {
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  @Matches(USERNAME, { message: 'username may contain letters, digits, dot, dash and underscore only' })
  username!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(200)
  password!: string;

  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  roleIds!: number[];
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SetUserRolesDto {
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  roleIds!: number[];
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(200)
  password!: string;
}

export class CreateRoleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  permissionIds!: number[];
}

export class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;
}

export class SetRolePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  permissionIds!: number[];
}

export class RoleRefResponse {
  id!: number;
  name!: string;
}

export class UserResponse {
  id!: number;
  username!: string;
  name!: string;
  isActive!: boolean;
  roles!: RoleRefResponse[];
}

export class RoleResponse {
  id!: number;
  name!: string;
  description!: string;
  isSystem!: boolean;
  permissionIds!: number[];
}

export class PermissionResponse {
  id!: number;
  action!: string;
  subject!: string;
}
