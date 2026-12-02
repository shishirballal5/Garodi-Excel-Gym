# Phase 2 Report — Identity, Access Control and Audit

Date: 2026-10-21 · Status: **complete**, verified against MySQL 9.7 and Redis on macOS.

Business rules confirmed on this date (GST, downgrades, freezes, refunds, receipts, editable plans) are recorded in `01-analysis-and-design.md` §1.5. They take effect in Phases 3–4; Phase 2 only adds the settings they need.

## What was built

| Area | Behaviour | Files |
| --- | --- | --- |
| Schema | `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `sessions`, `auth_events`, `audit_logs`; triggers make `audit_logs` and `auth_events` **append-only for every DB user** | `src/database/migrations/1792541000000-…`, `…1792541000001-…` |
| First admin | `npm run setup:admin` (prompt or env), refuses while any active admin exists, audited as a SYSTEM action. No public registration route exists for anyone. | `src/cli/setup-admin.ts`, `src/modules/identity/admin-bootstrap.ts` |
| Login | Staff: username + password. Members: Member ID (case-insensitive) + password, or 6-digit PIN when `auth.member_pin_enabled`. One generic error for unknown ID, wrong password, wrong portal, locked or suspended, with timing equalised for unknown IDs. | `auth.service.ts`, `auth.controller.ts` |
| Passwords | argon2id (OWASP defaults). Staff ≥ 12 chars, members ≥ 8, never containing the login ID; common passwords and weak PINs (repeated/sequential) rejected. | `password.service.ts`, `password-policy.ts` |
| Brute force | Per-account lockout (5 failures → 15 min, both admin-configurable) under a row lock so parallel attempts can't race the counter; per-IP limit on credential endpoints (10/min); Redis-backed rate-limit counters shared by all instances. | `auth.service.ts`, `common/throttle/` |
| Sessions | 15-min HS256 access token naming the user and session. Opaque refresh token (256-bit) stored only as SHA-256, in an HttpOnly, SameSite=Strict cookie scoped to `/api/v1/auth`; double-submit CSRF on refresh and logout. Rotation on every refresh, with **reuse detection that revokes the whole session family**; absolute 30-day session lifetime. | `session.service.ts`, `token.service.ts`, `auth-cookies.ts` |
| Authorisation | Global guards: rate limit → authenticate → authorise. Every route requires a token unless `@Public()`. Status, session and permissions are **re-read from MySQL on every request**, so logout, suspension and permission changes apply immediately. `@Audience('STAFF')` keeps members out of admin routes. | `access/auth.guard.ts`, `access/permissions.guard.ts` |
| Roles & permissions | 36-permission catalog covering every module in the design; seeded ADMIN (always everything, immutable) and STAFF (19 defaults, editable). Custom roles. **No escalation**: you can grant only permissions you hold; no one changes their own roles or status; the last active admin can't be demoted, suspended or deactivated. | `access/permissions.ts`, `access/access.service.ts`, `database/seeds/access.seed.ts` |
| Account management | Create staff (one-time temporary password, forced change at first login), set roles, suspend / reactivate / deactivate, revoke all sessions, reset credentials (staff targets need `users.manage`, member targets `members.update`). Every action requires a reason. | `users.service.ts`, `admin-users.controller.ts` |
| Audit | `AuditService.record(manager, …)` writes in the caller's transaction (commits or rolls back with the change), with actor, before/after, reason, request ID, IP and user agent from the request context; secrets redacted by key name. Explorer with filters for actor, action, entity, request ID and time range. | `modules/audit/` |
| Security events | Separate append-only stream: login OK/fail/blocked, lockouts, logout, refresh, refresh failures, **token reuse**, password changes, credential resets, session revocations, **access denials**. | `auth-events.service.ts` |

## New endpoints (all under `/api/v1`)

| Method & path | Who |
| --- | --- |
| `POST /auth/staff/login`, `POST /auth/member/login` | public, rate-limited |
| `POST /auth/refresh` | refresh cookie + CSRF header |
| `POST /auth/logout`, `GET /auth/me`, `POST /auth/password/change` | signed in (allowed while a temporary password is pending) |
| `GET/POST /admin/staff-users`, `GET /admin/staff-users/{id}`, `POST …/{id}/suspend`, `…/reactivate`, `…/deactivate` | `users.manage` |
| `PUT /admin/staff-users/{id}/roles` | `roles.manage` |
| `POST /admin/users/{id}/revoke-sessions`, `POST /admin/users/{id}/reset-credentials` | `users.manage` (staff) / `members.update` (members) |
| `GET /admin/permissions`, `GET/POST /admin/roles`, `PUT /admin/roles/{key}/permissions`, `DELETE /admin/roles/{key}` | `roles.manage` |
| `GET /admin/audit-logs`, `GET /admin/security-events` | `audit.read` |

## New environment variables

`JWT_ACCESS_SECRET` (≥ 32 chars; production rejects placeholders), `JWT_ACCESS_TTL_SECONDS` (900), `REFRESH_SESSION_TTL_DAYS` (30), `COOKIE_SECURE` (must be true in production), `AUTH_RATE_LIMIT_PER_MINUTE` (10).
New settings: `business.legal_name`, `business.address`, `business.gstin`, `business.state_code` (22, Chhattisgarh), and `membership.freeze_max_days` now has **no default** (R3).

## Tests

| Suite | Result |
| --- | --- |
| Unit | **50 passed** (adds password policy, PIN rules and audit redaction) |
| E2E | **51 passed**: 7 migrations/seeds, 15 HTTP foundation, **29 identity/access/audit** |
| Type-check | clean (`src` and `test`) |

The 29 identity tests cover:
- **Bootstrap:** the first admin is audited, a second is refused, weak passwords are rejected.
- **Login:** cookie flags; case-insensitive Member IDs; identical errors for every kind of failure; lockout after 5 failures, including **concurrent** attempts.
- **Tokens:** missing or forged tokens are rejected; members get 403 on admin routes.
- **Sessions:** refresh rotation; **reuse revoking the family**; CSRF required on refresh; logout invalidates the access token immediately.
- **Account management:** staff creation without exposing the password; forced first-login change that signs out other sessions.
- **Permissions:** denials are recorded; permission changes apply on the next request with before/after audit.
- **Safety rules:** no privilege escalation (granting unheld permissions, self-promotion, editing ADMIN); the **last-admin** rule; suspension taking effect on the next request; member credential reset.
- **Audit:** search by request ID, **rollback with the business transaction**, append-only triggers, the per-IP login limit returning 429.

Manual check on the compiled build: migrations → seed → `setup:admin` (and its refusal on a second run) → login → roles → refresh over real HTTP.

## Problems found and fixed

| Problem | Fix |
| --- | --- |
| MySQL refuses trigger creation for non-SUPER users while binary logging is on (default) | Documented one-time `SET PERSIST log_bin_trust_function_creators = 1`; the migration explains this if it fails. Triggers are a separate migration, so a failure leaves the tables intact and the step re-runnable (MySQL DDL can't roll back). |
| A failed current-password check rolled back its own security event | Event is committed before the error is returned |
| mysql2 reports matched rows as "affected" for `ON DUPLICATE KEY UPDATE`, so the seed miscounted | Insert and description refresh split into separate statements |
| Redis-backed rate-limit counters leaked between test runs | Tests clear Redis DB 15 before each app starts; refuses to clear DB 0 |

## Frontend integration notes (full document in Phase 8)

- `/member` login form: replace **phone** with **password/PIN**. Existing members need credentials. A staff member issues a temporary password (`POST /admin/users/{id}/reset-credentials`) and the member must change it at first login: watch for `user.mustChangePassword` and the 403 `details.code = PASSWORD_CHANGE_REQUIRED`.
- `/admin` login: post to `/auth/staff/login`; hide sidebar items using `user.permissions`. This is presentation only; the API enforces permissions.
- Keep the access token in memory, not localStorage. On 401, call `/auth/refresh` **once** (share one in-flight promise across tabs and requests) with `credentials: 'include'` and `X-CSRF-Token` set to the `gx_csrf` cookie, then retry with the new token. Every refresh retires the previous access token.
- The frontend (localhost:4010) and API (localhost:3200) are same-site, so SameSite=Strict cookies work in development. In production, serve both under the same registrable domain (e.g. `garodiexcelgym.com` and `api.garodiexcelgym.com`).

## Not done yet

- **Self-service "forgot password"** needs an email/SMS channel (notifications, Phase 5). Until then, resets go through staff (`reset-credentials`).
- Member profiles, Member ID generation, plans, memberships, payments, ledger and the rest: Phases 3–7.
- Optional audit hash chain (tamper evidence beyond the triggers): Phase 8 hardening.
