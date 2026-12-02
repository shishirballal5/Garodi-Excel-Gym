# Garodi Excel Gym — Backend

NestJS 12 + MySQL 8/9 + Redis API for the Garodi Excel Gym website, member portal and admin portal.

- Design and roadmap: [`docs/01-analysis-and-design.md`](docs/01-analysis-and-design.md)
- Progress reports: [`docs/02-phase-1-report.md`](docs/02-phase-1-report.md), [`docs/03-phase-2-report.md`](docs/03-phase-2-report.md), [`docs/04-phase-3-report.md`](docs/04-phase-3-report.md)

**Status:** Phases 1–3 done (foundation; logins, roles and audit; members, editable plans with GST, memberships, freezes, downgrades and the daily job). Payments come next; see the roadmap.

## Requirements (macOS)

| Tool | Version | Install |
| --- | --- | --- |
| Node.js | 22.12 or newer (22 LTS recommended) | `brew install node@22` |
| MySQL | 8.0 or newer | MySQL installer or `brew install mysql` |
| Redis | 6 or newer | `brew install redis && brew services start redis` |

## First-time setup

```bash
cd backend
npm install

# 1. Create the database and a dedicated app user (run once, as a MySQL admin)
mysql -u root -p <<'SQL'
CREATE DATABASE garodi_gym      CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE garodi_gym_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'garodi_app'@'127.0.0.1' IDENTIFIED BY 'choose-a-strong-password';
GRANT ALL PRIVILEGES ON garodi_gym.*      TO 'garodi_app'@'127.0.0.1';
GRANT ALL PRIVILEGES ON garodi_gym_test.* TO 'garodi_app'@'127.0.0.1';
-- Lets the migration create the triggers that make audit_logs and auth_events append-only
-- (needed because binary logging is on by default).
SET PERSIST log_bin_trust_function_creators = 1;
SQL

# 2. Configure
cp .env.example .env              # set DB_PASSWORD (keep DB_HOST=127.0.0.1) and JWT_ACCESS_SECRET (openssl rand -base64 48)
cp .env.test.example .env.test    # same credentials, DB_NAME=garodi_gym_test

# 3. Build the schema and seed defaults, roles and permissions (both are safe to re-run)
npm run migration:run
npm run seed

# 4. Create the first administrator (prompts for username, name and password).
#    Refuses if an active administrator already exists; there is no public sign-up.
npm run setup:admin

# 5. Start
npm run start:dev
```

- API: http://localhost:3200/api/v1
- Swagger UI (when `SWAGGER_ENABLED=true`): http://localhost:3200/api/docs
- Health: `GET /api/v1/health/live` (process up) and `GET /api/v1/health/ready` (MySQL + Redis reachable; 503 otherwise)

Port 3200 is the default because ports 3000 and 3100 were already used by other projects on this machine. The server binds IPv4 explicitly, so a busy port fails with `EADDRINUSE` instead of silently sharing it.

In VS Code, open the `backend` folder (or the repo root) and run the npm scripts from the terminal or the NPM Scripts panel.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run start:dev` | Watch mode with pretty logs |
| `npm run build` / `npm start` | Compile to `dist/` / run the compiled app |
| `npm run typecheck` | Strict type-check of `src` and `test` |
| `npm test` | Unit tests (no database needed) |
| `npm run test:e2e` | End-to-end tests against MySQL + Redis from `.env.test`. **Drops all tables in the test database** and refuses to run unless `DB_NAME` ends with `_test`. |
| `npm run migration:run` / `migration:revert` / `migration:show` | Apply / roll back one / list migrations |
| `npm run migration:create -- src/database/migrations/<Name>` | New empty migration |
| `npm run seed` | Insert default settings, permissions and system roles that don't exist yet (never overwrites changes) |
| `npm run setup:admin` | Create the first administrator (also the recovery path if every admin was deactivated) |

## Conventions

- **Schema changes only through migrations.** `synchronize` is hard-wired to `false`.
- **Money** is `DECIMAL(12,2)` in MySQL and integer paise (`bigint`) in code (`src/common/money`). Never use JS numbers for money.
- **Time**: timestamps are UTC `DATETIME(3)`. Membership dates are business dates (`DATE`, `Asia/Kolkata`) handled as `'YYYY-MM-DD'` strings (`src/common/time`). End dates are inclusive.
- **Errors** always look like `{ statusCode, error, message, details?, requestId }`. Stack traces never reach clients.
- Every response carries `X-Request-Id`. Send your own (8–128 chars of `[A-Za-z0-9._-]`) to correlate logs.
- **Validation** rejects unknown body fields, so clients cannot smuggle `price`, `status` or user IDs.

## Authentication in one paragraph

Staff log in with `POST /api/v1/auth/staff/login` and members with `POST /api/v1/auth/member/login` (Member ID + password, or a 6-digit PIN if an admin enables it). Both return a 15-minute access token (send it as `Authorization: Bearer …`) and set two cookies: `gx_rt`, the HttpOnly refresh token scoped to `/api/v1/auth`, and `gx_csrf`. Call `POST /api/v1/auth/refresh` with the header `X-CSRF-Token: <gx_csrf value>` to get a new access token. Each refresh rotates the refresh token and retires the previous session, so always use the newest access token and never run two refreshes at once: replaying an old refresh token is treated as theft and signs the user out everywhere. Every route except health, login and refresh requires a token, and permissions are re-checked against the database on every request.

## Notes on the toolchain

- NestJS 12 ships ES modules. The app stays CommonJS and loads Nest through Node's `require(esm)` support (Node 22.12+). Jest needs `--experimental-vm-modules` for the same reason; the npm test scripts set it.
- TypeScript is pinned to 6.0.x because ts-jest does not support TypeScript 7 yet.
- npm 11 blocks dependency install scripts by default. None are needed: `@scarf/scarf` is telemetry, and the other two have prebuilt binaries.
