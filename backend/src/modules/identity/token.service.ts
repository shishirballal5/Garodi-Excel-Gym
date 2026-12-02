import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { EnvironmentVariables } from '../../config/env.validation';
import type { UserType } from '../access/principal';

export interface AccessClaims {
  sub: string;
  sid: string;
  typ: UserType;
}

const ISSUER = 'garodi-gym';
const AUDIENCE = 'garodi-gym-api';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccess(claims: AccessClaims): Promise<string> {
    return this.jwt.signAsync(claims, {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      algorithm: 'HS256',
      expiresIn: this.accessTtlSeconds,
      issuer: ISSUER,
      audience: AUDIENCE,
    });
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    try {
      const claims = await this.jwt.verifyAsync<AccessClaims & { iat: number }>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      if (typeof claims.sub !== 'string' || typeof claims.sid !== 'string' || (claims.typ !== 'STAFF' && claims.typ !== 'MEMBER')) {
        throw new Error('malformed claims');
      }
      return { sub: claims.sub, sid: claims.sid, typ: claims.typ };
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  /** Opaque refresh token: 256 random bits. Only its SHA-256 is stored. */
  newRefreshToken(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: TokenService.hashRefresh(token) };
  }

  static hashRefresh(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  newCsrfToken(): string {
    return randomBytes(24).toString('base64url');
  }
}
