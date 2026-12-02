import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthEventsService } from '../identity/auth-events.service';
import { PERMISSIONS_KEY } from './decorators';
import type { PermissionKey } from './permissions';
import { can, type Principal } from './principal';

/** Global guard (runs after AuthGuard): enforces @RequirePermissions and records denials as security events. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly events: AuthEventsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(PERMISSIONS_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!required?.length) return true;

    const req = ctx.switchToHttp().getRequest<Request & { principal?: Principal }>();
    const principal = req.principal;
    if (principal && can(principal, ...required)) return true;

    const missing = principal ? required.filter((p) => !principal.permissions.has(p)) : required;
    await this.events.record('ACCESS_DENIED', {
      userId: principal?.userId ?? null,
      detail: `${req.method} ${req.route?.path ?? req.path} missing ${missing.join(',')}`,
      sessionId: principal?.sessionId ?? null,
    });
    throw new ForbiddenException({ message: 'You do not have permission to do this', details: { missing } });
  }
}
