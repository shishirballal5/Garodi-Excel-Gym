import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RequestContext } from '../../common/context/request-context';
import { TokenService } from '../identity/token.service';
import { AccessService } from './access.service';
import { ALLOW_PENDING_PASSWORD_KEY, AUDIENCE_KEY, PUBLIC_KEY } from './decorators';
import type { Principal, UserType } from './principal';

/**
 * Global guard: every route requires a valid access token unless marked @Public().
 * The token only identifies the user and session; status, session validity and permissions
 * are re-read from MySQL on every request.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { principal?: Principal }>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Authentication required');

    const claims = await this.tokens.verifyAccess(header.slice(7).trim());
    const principal = await this.access.loadPrincipal(claims.sub, claims.sid);
    if (!principal || principal.type !== claims.typ) throw new UnauthorizedException('Session is no longer valid');

    const audience = this.reflector.getAllAndOverride<UserType | undefined>(AUDIENCE_KEY, targets);
    if (audience && principal.type !== audience) throw new ForbiddenException('This endpoint is not available for your account type');

    if (principal.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD_KEY, targets)) {
      throw new ForbiddenException({ message: 'You must change your temporary password first', details: { code: 'PASSWORD_CHANGE_REQUIRED' } });
    }

    req.principal = principal;
    RequestContext.setActor(principal.userId);
    return true;
  }
}
