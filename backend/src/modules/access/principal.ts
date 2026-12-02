import type { PermissionKey } from './permissions';

export type UserType = 'STAFF' | 'MEMBER';

/** The authenticated caller, rebuilt from the database on every request (never trusted from the token alone). */
export interface Principal {
  userId: string;
  type: UserType;
  loginId: string;
  displayName: string;
  sessionId: string;
  roles: string[];
  permissions: ReadonlySet<PermissionKey>;
  mustChangePassword: boolean;
}

export function can(principal: Principal, ...keys: PermissionKey[]): boolean {
  return keys.every((k) => principal.permissions.has(k));
}
