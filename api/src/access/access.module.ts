import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PermissionsController, RolesController, UsersController } from './access.controller.js';
import { AccessService } from './access.service.js';

@Module({
  imports: [AuthModule],
  controllers: [UsersController, RolesController, PermissionsController],
  providers: [AccessService],
})
export class AccessModule {}
