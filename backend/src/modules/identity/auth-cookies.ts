import { timingSafeEqual } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';

export const REFRESH_COOKIE = 'gx_rt';
export const CSRF_COOKIE = 'gx_csrf';
export const CSRF_HEADER = 'x-csrf-token';
/** The refresh cookie is only ever sent to the auth endpoints. */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * Refresh token: HttpOnly (unreadable by JavaScript), SameSite=Strict, scoped to /api/v1/auth.
 * CSRF token: readable by the frontend, which echoes it in X-CSRF-Token on refresh and logout
 * (double-submit), so another site cannot trigger those requests with the user's cookies.
 */
export function setAuthCookies(res: Response, refreshToken: string, csrfToken: string, expiresAt: Date, secure: boolean): void {
  const base: CookieOptions = { secure, sameSite: 'strict', expires: expiresAt };
  res.cookie(REFRESH_COOKIE, refreshToken, { ...base, httpOnly: true, path: REFRESH_COOKIE_PATH });
  res.cookie(CSRF_COOKIE, csrfToken, { ...base, httpOnly: false, path: '/' });
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH, secure, sameSite: 'strict', httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { path: '/', secure, sameSite: 'strict' });
}

export function assertCsrf(req: Request): void {
  const cookie = (req.cookies as Record<string, string | undefined>)[CSRF_COOKIE];
  const header = req.headers[CSRF_HEADER];
  const value = Array.isArray(header) ? header[0] : header;
  if (!cookie || !value || cookie.length !== value.length || !timingSafeEqual(Buffer.from(cookie), Buffer.from(value))) {
    throw new ForbiddenException('Missing or invalid CSRF token');
  }
}

export function readRefreshCookie(req: Request): string | undefined {
  const v = (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];
  return typeof v === 'string' && v.length > 0 && v.length <= 128 ? v : undefined;
}
