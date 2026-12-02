# Phase 1 Report — Foundation

Date: 2026-10-21 · Status: **complete**, verified against MySQL 9.7 and Redis on macOS (Node 26).

## What was built

| Area | Implementation | Files |
| --- | --- | --- |
| Project | NestJS 12, TypeScript 6 strict (`noUncheckedIndexedAccess`, `noImplicitOverride`, …), pinned dependency versions at least two weeks old | `package.json`, `tsconfig*.json`, `nest-cli.json` |
| Configuration | Every env var validated at boot with class-validator; the app refuses to start on bad config; production rejects `*` and `http://` CORS origins | `src/config/*` |
| Database | MySQL via TypeORM 1.1; one options builder for app and CLI; `synchronize: false` hard-wired; UTC timestamps; `DATE` columns kept as strings; DECIMAL/BIGINT returned as strings | `src/database/typeorm-options.ts`, `data-source.ts`, `database.module.ts` |
| Migrations & seeds | First migration (`app_settings`); idempotent seed of 9 default business settings that never overwrites admin changes | `src/database/migrations/`, `src/database/seeds/` |
| HTTP security | Helmet (JSON-only CSP, `frame-ancestors 'none'`), CORS allowlist with credentials, `x-powered-by` off, configurable proxy trust, cookie parser, raw body kept for webhook signatures | `src/bootstrap.ts`, `src/main.ts` |
| Validation | Global `ValidationPipe`: whitelist + reject unknown fields, no implicit type coercion, flattened error details | `src/bootstrap.ts` |
| Errors | One response shape `{statusCode, error, message, details?, requestId}`; 500s never leak messages or stacks | `src/common/errors/` |
| Logging | Structured JSON logs (pino) with per-request correlation ID (`X-Request-Id`, validated or generated), redaction of auth headers, cookies, passwords, tokens and signatures; no bodies or query strings logged | `src/common/logging/` |
| Rate limiting | Global throttler (120 req/min default) with per-route overrides; 429 in the standard error shape | `src/app.module.ts` |
| Health | `GET /api/v1/health/live` (process only) and `GET /api/v1/health/ready` (MySQL + Redis, 503 when either is down) | `src/health/` |
| API docs | Swagger UI at `/api/docs`, OpenAPI JSON at `/api/docs/openapi.json`, toggled by `SWAGGER_ENABLED` | `src/bootstrap.ts` |
| Domain utilities | Exact money in integer paise with Indian-format display; business dates in Asia/Kolkata with inclusive end dates | `src/common/money/`, `src/common/time/` |

## Commands

```bash
cd backend
npm install
npm run typecheck        # src + test
npm test                 # unit
npm run test:e2e         # needs .env.test → disposable *_test database
npm run migration:run && npm run seed
npm run start:dev        # http://localhost:3200/api/v1, docs at /api/docs
```

## Environment variables

`NODE_ENV`, `PORT` (3200), `HOST` (0.0.0.0), `CORS_ORIGINS`, `TRUST_PROXY_HOPS`, `SWAGGER_ENABLED`, `LOG_LEVEL`, `BUSINESS_TIMEZONE` (Asia/Kolkata), `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL`, `DB_POOL_SIZE`, `DB_LOG_QUERIES`, `REDIS_URL`, `THROTTLE_TTL_MS`, `THROTTLE_LIMIT`, `APP_VERSION` (optional). Placeholders are in `.env.example` and `.env.test.example`.

## Tests executed

| Suite | Result | Covers |
| --- | --- | --- |
| Unit (`npm test`) | **37 passed**, 4 suites | env validation (defaults, missing vars, production CORS rules, timezone); error mapping (404, validation details, structured details, hidden internals, 429); money (parsing, rejection of bad input, exact sums, Indian grouping); business dates (IST day boundary, inclusive end for 30/90/180/365 days, leap years, invalid dates) |
| E2E (`npm run test:e2e`) | **20 passed**, 2 suites | migrations on an empty database, no-sync guarantee, column layout, idempotent seed that keeps admin edits, revert and re-apply; liveness, readiness up, **readiness 503 with Redis down**, request-ID echo and replacement, error shape, hidden 500 internals, unknown-field rejection, no type coercion, Helmet headers, CORS allow/deny, 429 throttling, OpenAPI paths |
| Type-check (`npm run typecheck`) | clean | `src` and `test` under strict settings |

Manual check against the compiled build (`node dist/main.js`, `NODE_ENV=production`): all of the above behaved the same over real HTTP.

## Problems found and fixed during Phase 1

| Problem | Fix |
| --- | --- |
| NestJS 12 is ESM-only; Jest could not load it from CommonJS tests | Test scripts run Jest with `--experimental-vm-modules`; the app uses Node's `require(esm)` (Node ≥ 22.12, recorded in `engines`) |
| `@nestjs/schematics` 12 requires TypeScript ≥ 6; ts-jest requires < 7 | Pinned TypeScript 6.0.3 |
| TypeORM 1.x removed the MySQL `decimalNumbers` option | Rely on `supportBigNumbers` + `bigNumberStrings` (DECIMAL returned as strings) |
| Ports 3000 and 3100 were held by other local projects on IPv4; the API bound IPv6 alongside and requests silently reached the other app | Default port 3200 and explicit IPv4 bind (`HOST`), so a busy port now fails with `EADDRINUSE` |
| Redis health check left its timeout timer running | Timer cleared in `finally` |
| `.env.test` values not visible inside Jest's per-file `process.env` | Test setup parses the file and assigns values directly; refuses any `DB_NAME` not ending in `_test` |

## Not done yet (by design)

- No business endpoints. Identity, members, plans, memberships, payments, ledger, attendance, trainers, content, enquiries, inventory, expenses, notifications, audit and reporting are Phases 2–7.
- Rate-limit storage is in-memory (correct for one instance). It moves to Redis in Phase 2 so limits hold across instances.
- No BullMQ queues yet (added with the first background job in Phase 3).
- Backup/restore, deployment and production migration runbooks: Phase 8.
- Frontend integration document: Phase 8, with endpoint contracts added per phase.

## Needed from you before Phase 2

1. Answers to the five open questions in `01-analysis-and-design.md` §1.4: GST, downgrades, freezes, refund policy and receipt numbering.
2. Your own MySQL credentials in `backend/.env` and `backend/.env.test`. Testing used a throwaway MySQL instance, now stopped.
