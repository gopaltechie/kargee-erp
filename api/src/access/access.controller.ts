import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BEARER_AUTH } from '../app.constants.js';
import type { AppAbility } from '../auth/ability.service.js';
import { type AuthUser, CheckAbility, CurrentAbility, CurrentUser } from '../auth/auth.decorators.js';
import { PageQuery } from '../common/pagination.js';
import {
  CreateRoleDto,
  CreateUserDto,
  PermissionResponse,
  ResetPasswordDto,
  RoleResponse,
  SetRolePermissionsDto,
  SetUserRolesDto,
  UpdateRoleDto,
  UpdateUserDto,
  UserResponse,
} from './access.dto.js';
import { AccessService } from './access.service.js';

@ApiTags('users')
@ApiBearerAuth(BEARER_AUTH)
@Controller('users')
export class UsersController {
  constructor(private readonly access: AccessService) {}

  @Get()
  @CheckAbility('read', 'User')
  @ApiOperation({ summary: 'List users' })
  list(@Query() query: PageQuery) {
    return this.access.listUsers(query);
  }

  @Get(':id')
  @CheckAbility('read', 'User')
  @ApiOkResponse({ type: UserResponse })
  get(@Param('id', ParseIntPipe) id: number) {
    return this.access.getUser(id);
  }

  @Post()
  @CheckAbility('create', 'User')
  @ApiOperation({ summary: 'Create a user. The roles must not exceed your own permissions.' })
  create(@Body() dto: CreateUserDto, @CurrentAbility() ability: AppAbility) {
    return this.access.createUser(dto, ability);
  }

  @Patch(':id')
  @CheckAbility('update', 'User')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUserDto, @CurrentUser() actor: AuthUser) {
    return this.access.updateUser(id, dto, actor.id);
  }

  @Put(':id/roles')
  @CheckAbility('update', 'User')
  setRoles(@Param('id', ParseIntPipe) id: number, @Body() dto: SetUserRolesDto, @CurrentAbility() ability: AppAbility) {
    return this.access.setUserRoles(id, dto.roleIds, ability);
  }

  @Post(':id/password')
  @HttpCode(204)
  @CheckAbility('update', 'User')
  @ApiOperation({ summary: 'Set a new password and sign the user out everywhere' })
  async resetPassword(@Param('id', ParseIntPipe) id: number, @Body() dto: ResetPasswordDto): Promise<void> {
    await this.access.resetPassword(id, dto.password);
  }
}

@ApiTags('roles')
@ApiBearerAuth(BEARER_AUTH)
@Controller('roles')
export class RolesController {
  constructor(private readonly access: AccessService) {}

  @Get()
  @CheckAbility('read', 'Role')
  @ApiOkResponse({ type: [RoleResponse] })
  list() {
    return this.access.listRoles();
  }

  @Get(':id')
  @CheckAbility('read', 'Role')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.access.getRole(id);
  }

  @Post()
  @CheckAbility('create', 'Role')
  @ApiOperation({ summary: 'Create a role. You can only include permissions you hold.' })
  create(@Body() dto: CreateRoleDto, @CurrentAbility() ability: AppAbility) {
    return this.access.createRole(dto, ability);
  }

  @Patch(':id')
  @CheckAbility('update', 'Role')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRoleDto) {
    return this.access.updateRole(id, dto);
  }

  @Put(':id/permissions')
  @CheckAbility('update', 'Role')
  setPermissions(@Param('id', ParseIntPipe) id: number, @Body() dto: SetRolePermissionsDto, @CurrentAbility() ability: AppAbility) {
    return this.access.setRolePermissions(id, dto.permissionIds, ability);
  }

  @Delete(':id')
  @HttpCode(204)
  @CheckAbility('delete', 'Role')
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    await this.access.deleteRole(id);
  }
}

@ApiTags('permissions')
@ApiBearerAuth(BEARER_AUTH)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly access: AccessService) {}

  @Get()
  @CheckAbility('read', 'Role')
  @ApiOperation({ summary: 'The permission catalogue roles are built from' })
  @ApiOkResponse({ type: [PermissionResponse] })
  list() {
    return this.access.listPermissions();
  }
}
