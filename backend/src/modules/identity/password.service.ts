import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * argon2id with the library defaults (m=19 MiB, t=2, p=1), which match the OWASP recommendation.
 * Hash parameters are encoded in each hash, so they can be raised later without breaking old hashes.
 */
@Injectable()
export class PasswordService {
  /** Verified against when the login ID does not exist, so response time does not reveal valid IDs. */
  private dummyHash: Promise<string> | null = null;

  hash(plain: string): Promise<string> {
    return hash(plain);
  }

  async verify(storedHash: string | null, plain: string): Promise<boolean> {
    if (!storedHash) {
      this.dummyHash ??= hash('timing-equaliser-not-a-real-password');
      await verify(await this.dummyHash, plain).catch(() => false);
      return false;
    }
    try {
      return await verify(storedHash, plain);
    } catch {
      return false;
    }
  }

  /** One-time password handed to a user by staff. 12 characters without look-alike glyphs (~70 bits). */
  generateTemporary(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let out = '';
    for (let i = 0; i < 12; i++) out += alphabet[randomInt(alphabet.length)];
    return out;
  }
}
