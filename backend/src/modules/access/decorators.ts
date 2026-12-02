import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { PermissionKey } from './permissions';
import type { Principal, UserType } from './principal';

export const PUBLIC_KEY = 'garodi:public';
export const PERMISSIONS_KEY = 'garodi:permissions';
export const AUDIENCE_KEY = 'garodi:audience';
export const ALLOW_PENDING_PASSWORD_KEY = 'garodi:allow-pending-password';

/** No authentication required. Everything else requires a valid access token by default. */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

/** Caller must hold every listed permission. Checked server-side on every request. */
export const RequirePermissions = (...keys: PermissionKey[]) => SetMetadata(PERMISSIONS_KEY, keys);

/** Restricts a controller or route to staff or members. */
export const Audience = (type: UserType) => SetMetadata(AUDIENCE_KEY, type);

/** Route usable while the account still has a temporary password (change password, logout, me). */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);

/** Injects the authenticated principal. */
export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext): Principal => {
  const req = ctx.switchToHttp().getRequest<{ principal?: Principal }>();
  if (!req.principal) throw new Error('CurrentPrincipal used on a route without authentication');
  return req.principal;
});
