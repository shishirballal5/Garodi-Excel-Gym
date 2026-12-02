import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiCookieAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthRateLimited } from '../../common/throttle/auth-throttle';
import type { EnvironmentVariables } from '../../config/env.validation';
import { AllowPendingPasswordChange, CurrentPrincipal, Public } from '../access/decorators';
import type { Principal } from '../access/principal';
import { assertCsrf, clearAuthCookies, CSRF_HEADER, readRefreshCookie, setAuthCookies } from './auth-cookies';
import { AuthService, type AuthUserView, type LoginResult } from './auth.service';
import { ChangePasswordDto, MemberLoginDto, StaffLoginDto } from './dto';
import { TokenService } from './token.service';

interface TokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: AuthUserView;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Public()
  @AuthRateLimited()
  @Post('staff/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Staff login (username + password). Sets the refresh and CSRF cookies.' })
  async staffLogin(@Body() dto: StaffLoginDto, @Res({ passthrough: true }) res: Response): Promise<TokenResponse> {
    return this.respond(res, await this.auth.login('STAFF', dto.username, dto.password));
  }

  @Public()
  @AuthRateLimited()
  @Post('member/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Member login (Member ID + password or PIN). Sets the refresh and CSRF cookies.' })
  async memberLogin(@Body() dto: MemberLoginDto, @Res({ passthrough: true }) res: Response): Promise<TokenResponse> {
    return this.respond(res, await this.auth.login('MEMBER', dto.memberId, dto.password));
  }

  @Public()
  @AuthRateLimited()
  @Post('refresh')
  @HttpCode(200)
  @ApiCookieAuth('gx_rt')
  @ApiHeader({ name: CSRF_HEADER, description: 'Value of the gx_csrf cookie', required: true })
  @ApiOperation({ summary: 'Rotate the refresh cookie and get a new access token' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<TokenResponse> {
    assertCsrf(req);
    const token = readRefreshCookie(req);
    if (!token) throw new UnauthorizedException('Session expired. Please log in again.');
    try {
      return this.respond(res, await this.auth.refresh(token));
    } catch (err) {
      clearAuthCookies(res, this.secure);
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(204)
  @AllowPendingPasswordChange()
  @ApiBearerAuth('access-token')
  @ApiHeader({ name: CSRF_HEADER, description: 'Value of the gx_csrf cookie', required: true })
  @ApiOperation({ summary: 'Revoke the current session and clear cookies' })
  async logout(@CurrentPrincipal() principal: Principal, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    assertCsrf(req);
    await this.auth.logout(principal);
    clearAuthCookies(res, this.secure);
  }

  @Get('me')
  @AllowPendingPasswordChange()
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'The signed-in user, roles and permissions' })
  me(@CurrentPrincipal() principal: Principal): AuthUserView {
    return this.auth.view(principal);
  }

  @Post('password/change')
  @HttpCode(204)
  @AuthRateLimited()
  @AllowPendingPasswordChange()
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Change own password; signs out all other sessions' })
  async changePassword(@CurrentPrincipal() principal: Principal, @Body() dto: ChangePasswordDto): Promise<void> {
    await this.auth.changePassword(principal, dto.currentPassword, dto.newPassword);
  }

  private get secure(): boolean {
    return this.config.get('COOKIE_SECURE', { infer: true });
  }

  private respond(res: Response, result: LoginResult): TokenResponse {
    setAuthCookies(res, result.session.refreshToken, this.tokens.newCsrfToken(), result.session.expiresAt, this.secure);
    // Tokens must never be cached by browsers or proxies.
    res.setHeader('Cache-Control', 'no-store');
    return { accessToken: result.accessToken, tokenType: 'Bearer', expiresIn: result.expiresIn, user: result.user };
  }
}
