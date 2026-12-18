import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AppAbility } from './ability.service.js';

export const IS_PUBLIC_KEY = 'auth:public';
export const ANY_SIGNED_IN_KEY = 'auth:any-signed-in';
export const CHECK_ABILITY_KEY = 'auth:check-ability';

export interface AuthUser {
  id: number;
  username: string;
  name: string;
}

export type AuthenticatedRequest = Request & { user?: AuthUser; ability?: AppAbility };

/** Open to everyone, signed in or not. Use sparingly: health probes, login, refresh. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Any signed-in user may call it (for example `GET /auth/me`). */
export const AnySignedInUser = () => SetMetadata(ANY_SIGNED_IN_KEY, true);

/** The signed-in user needs this permission. A route with none of these three decorators is denied. */
export const CheckAbility = (action: string, subject: string) => SetMetadata(CHECK_ABILITY_KEY, [action, subject]);

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthUser => {
  const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  if (!user) throw new Error('CurrentUser used on a route that is not authenticated');
  return user;
});

export const CurrentAbility = createParamDecorator((_data: unknown, context: ExecutionContext): AppAbility => {
  const ability = context.switchToHttp().getRequest<AuthenticatedRequest>().ability;
  if (!ability) throw new Error('CurrentAbility used on a route without an ability check');
  return ability;
});
