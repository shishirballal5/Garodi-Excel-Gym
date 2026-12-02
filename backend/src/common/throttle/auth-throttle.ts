import { SetMetadata, type ExecutionContext } from '@nestjs/common';

export const AUTH_THROTTLE_KEY = 'garodi:auth-throttle';

/**
 * Marks a route as a credential endpoint (login, refresh, password change).
 * The stricter `auth` throttler (AUTH_RATE_LIMIT_PER_MINUTE per IP) applies only to these routes.
 */
export const AuthRateLimited = () => SetMetadata(AUTH_THROTTLE_KEY, true);

export function isAuthRateLimited(context: ExecutionContext): boolean {
  return Reflect.getMetadata(AUTH_THROTTLE_KEY, context.getHandler()) === true;
}
