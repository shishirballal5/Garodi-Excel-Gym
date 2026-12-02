# Garodi Excel Gym Backend — Analysis and Design

Status: **approved** — business rules confirmed in §1.5. Phases 1–3 complete; Phase 4 (payments) next.
Scope source: the *Garodi Excel Gym — UI Guide* and the frontend in `../src`.

---

## 1. Analysis of the existing frontend

### 1.1 What exists today

| Area | Screens | Current data source | Persists? |
| --- | --- | --- | --- |
| Public site | Home, Trainers (+detail pop-up, Book Session), Gallery (filters, lightbox), Achievements (timeline, champions), Join Us (plan picker + enquiry form) | `src/data/gymData.ts` constants | No — enquiry form and Book Session do nothing |
| Member portal | `/member` login (Member ID + phone), `/member/dashboard` (Overview / Renew / Payment tabs) | `MEMBERS`, `PLANS` constants; `sessionStorage.memberId` | No |
| Admin portal | `/admin` login (hard-coded `admin` / `garodi2024`), `/admin/dashboard` (Overview, Members, Trainers, Payments, Gallery) | Same constants, React state | No — lost on refresh |
| Payments | Static UPI QR (`upi://pay?...`) with amount + note; "Payment Done" / "Pay at Counter" show *Renewal Requested* | `UPI` constant, `upiLink()` | No verification at all |

### 1.2 Demo data and placeholders to be replaced
- `MEMBERS` (GEG001–GEG005, phone used as the login secret), `TRAINERS`, `GALLERY`, `ACHIEVEMENTS`, `ACHIEVERS`, `PLANS` in `gymData.ts`.
- UPI ID `garodiexcelgym@upi` (placeholder).
- Admin credentials in `src/pages/AdminLogin.tsx`.
- Home-page marketing numbers (14+ years, 600+ members, 30+ titles) — static copy, not metrics.
- Admin "Revenue" = sum of `members[].paid` — not a financial figure.

### 1.3 Gaps between frontend and requirements

| # | Frontend today | Requirement | Consequence |
| --- | --- | --- | --- |
| G1 | Member login = Member ID + **phone number** | Member ID + **password/PIN** | Login form changes; first-login / reset flow needed |
| G2 | Admin login = username + password, no roles | Staff accounts with RBAC, no public registration | Login posts to API; sidebar items gated by permissions |
| G3 | "Payment Done" button is trusted | Only verified gateway webhooks or authorised staff confirm payments | Member flow becomes: create renewal request → Razorpay Checkout → poll status |
| G4 | Static UPI QR | Verified online payments | Static QR can remain only as a **counter** method that staff confirm |
| G5 | Upgrade/downgrade not distinguished | Full-price upgrade, no credit | Renew tab must show "starts on …" from the API quote |
| G6 | Gallery Upload/Delete are visual only | Presigned object-storage uploads | Admin gallery needs an upload flow |
| G7 | No attendance, bookings, expenses, inventory, audit UI | Required backend modules | New admin screens are **frontend work outstanding** |
| G8 | Status `Active/Expired` stored on member | Status derived from memberships + member account status | Frontend reads `membershipStatus` from API |

### 1.4 Assumptions (decisions I made) and open questions

**Assumptions — used unless you say otherwise**

| ID | Assumption |
| --- | --- |
| A1 | Business timezone **Asia/Kolkata**. All timestamps stored in UTC (`DATETIME(3)`); membership start/end are business **dates** (`DATE`). |
| A2 | Membership end date is **inclusive**: a 30-day plan starting 1 Oct ends 30 Oct (`end = start + days − 1`). |
| A3 | Renewal **before** expiry starts the day after the current end date. Renewal **after** expiry starts on the business date the payment is verified. |
| A4 | Upgrade = new plan starts on the activation date; the current membership is closed as `SUPERSEDED` effective the previous day; full new-plan price, **no credit**. |
| A5 | Member IDs keep the existing format `GEG` + zero-padded sequence (GEG006, GEG007 … GEG1000), generated inside a locked transaction. |
| A6 | Member secret = password (min 8 chars) **or** 6-digit PIN when setting `auth.member_pin_enabled = true`. Lockout: 5 failures → 15-minute lock per account, plus IP rate limits. |
| A7 | Online gateway = **Razorpay** behind a `PaymentProvider` interface. Counter methods: `CASH`, `UPI_COUNTER`, `CARD_POS`, `BANK_TRANSFER`. |
| A8 | Access token: JWT, 15 min, `Authorization: Bearer`. Refresh: opaque random token, 30 days, rotated on every use, stored **hashed**, sent in an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/auth`, with reuse detection (reuse revokes the whole session family). Refresh/logout require a double-submit CSRF header. |
| A9 | Money: `DECIMAL(12,2)` INR in MySQL; integer **paise** (`bigint`) in application code. |
| A10 | ~~Freeze default of 30 days~~ — superseded by R3 (§1.5). |
| A11 | Accounting: membership fees are credited to **Deferred Membership Revenue** on collection and recognised into **Membership Revenue** by a daily job over the membership period. |
| A12 | Renewal requests expire after 30 minutes if unpaid (gateway orders are re-created on retry). |

### 1.5 Confirmed business rules (decided 2026-10-21)

These replace the earlier open questions. They override A10 where they differ.

| # | Rule | Implementation consequence |
| --- | --- | --- |
| R1 | **GST: plan prices are GST-inclusive** (pending the accountant's confirmation). Taxable value = total ÷ (1 + rate); GST = total − taxable value. | Each plan stores its own tax config (`tax_rate`, `tax_inclusive`, `sac_code`); there is no global 18%. Every payment snapshots `tax_rate`, `taxable_value`, `cgst`, `sgst`, `igst`, `total`. Intra-state supply → CGST and SGST split equally; inter-state → IGST. Rounding (assumption, to confirm with the accountant): taxable value rounded to the nearest paisa, GST = total − taxable, CGST = ⌊GST ÷ 2⌋ paise, SGST = GST − CGST. |
| R2 | **Downgrades take effect when the current membership ends.** No refund or credit. | Stored as a `scheduled_plan_changes` row (PENDING → APPLIED / CANCELLED / MODIFIED). The new membership starts the day after the current end date. Staff may cancel or modify a pending change, with an audit record. Upgrades stay immediate at the full new-plan price. |
| R3 | **Freezes are off until an administrator enables and configures them.** | `membership.freeze_enabled = false` by default; `membership.freeze_max_days` has **no default value** (null) and must be set before freezes can be requested. Freeze requests have REQUESTED → APPROVED / REJECTED / CANCELLED, with approver and timestamps. Overlaps are rejected. The end date moves only through an approved freeze, recorded as a membership event. |
| R4 | **Full and partial refunds**, requested by authorised staff and approved by a separate approver. | Permissions `refunds.request` and `refunds.approve` are separate, and **a requester can never approve their own refund** (enforced in the service, not just the UI). Refundable balance = captured amount − completed and in-flight refunds, checked under a row lock. Online refunds are final only after a verified provider response or webhook. Counter refunds record the method and need confirmation. Original payments are never modified. |
| R5 | **Receipt numbers** `GEG/2026-27/000123`: sequential per Indian financial year (1 Apr–31 Mar), restarting at 000001. | Server-side `document_sequences (series, financial_year)` row-locked inside the payment transaction; unique index on the number; numbers are never reused (voids keep their number). Separate series: payment receipts `GEG/…`, refund credit notes `GEG/CN/2026-27/000001` (assumption). The receipt shows the gym's configured legal details (`app_settings`: legal name, address, GSTIN, state code). |
| A13 | For a higher-priced plan while a membership is live, the member chooses: extend after the current one, or upgrade now at full price (remaining days forfeited, shown in the quote). |
| R6 | **Membership plans are editable** by authorised admins: name, price, duration, features, tax config, availability and display order. | Edits affect future purchases only. Every membership and payment keeps a snapshot of the plan name, duration, price and tax at purchase time. An open renewal request keeps its quoted price until it expires (30 min). Plans are deactivated rather than deleted once used. Every edit is audited with before/after values. |

---

## 2. Module architecture (modular monolith)

```
backend/src
├── main.ts                     bootstrap: helmet, CORS allowlist, cookies, versioning, Swagger
├── app.module.ts
├── config/                     typed + validated environment configuration
├── database/                   TypeORM data source, migrations, seeds, transaction helper
├── common/                     filters, interceptors, request context (correlation id), money, pagination
├── health/                     liveness + readiness (MySQL, Redis)
└── modules/
    ├── identity/               users, sessions, login, refresh, password reset, auth_events
    ├── access/                 roles, permissions, guards (@RequirePermissions)
    ├── members/                profiles, Member ID generator, notes, timeline, CRM link
    ├── plans/                  membership plans (admin-managed, seeded)
    ├── memberships/            lifecycle, renewal requests, freezes, expiry job
    ├── payments/               orders, provider adapters, webhooks, counter payments, refunds
    ├── ledger/                 accounts, journal entries/lines, recognition, reconciliation, cash sessions
    ├── attendance/             check-in/out, rejections, corrections, reports
    ├── trainers/               profiles, availability, bookings
    ├── content/                gallery, achievements, public plan display, media (presigned URLs)
    ├── enquiries/              CRM pipeline, follow-ups, conversion
    ├── inventory/              (optional) products, suppliers, stock movements, sales
    ├── expenses/               (optional) categories, expenses, approvals
    ├── notifications/          email/SMS adapters, notification_logs
    ├── audit/                  audit writer (same-transaction), explorer API
    ├── reporting/              dashboard metrics, financial summaries, exports
    └── jobs/                   BullMQ queues, outbox relay, scheduled_job_runs
```

Rules: a module owns its tables; other modules call its **service**, never its repositories. Cross-module side effects go through the **transactional outbox** (e.g. `payment.captured` → memberships activates → ledger posts → notifications sends receipt).

---

## 3. Database design

Conventions: InnoDB, `utf8mb4_0900_ai_ci`; PK `BIGINT UNSIGNED AUTO_INCREMENT` unless stated; `created_at`/`updated_at` `DATETIME(3)` UTC; `version INT` for optimistic locking on mutable aggregates; soft archive via `archived_at` (never on financial tables).

### 3.1 Identity and access
| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `users` | `id`, `type ENUM(STAFF,MEMBER)`, `login_id` (staff username or Member ID), `email`, `phone`, `password_hash`, `status ENUM(ACTIVE,SUSPENDED,DEACTIVATED)`, `failed_login_count`, `locked_until`, `password_changed_at`, `must_change_password` | UQ(`login_id`), UQ(`email`) nullable |
| `roles` | `id`, `key`, `name`, `is_system` | UQ(`key`) |
| `permissions` | `id`, `key` (e.g. `payments.counter.confirm`), `description` | UQ(`key`) |
| `user_roles` | `user_id`, `role_id`, `granted_by`, `granted_at` | PK(`user_id`,`role_id`) |
| `role_permissions` | `role_id`, `permission_id` | PK(both) |
| `sessions` | `id CHAR(36)`, `user_id`, `family_id`, `refresh_hash`, `expires_at`, `revoked_at`, `revoked_reason`, `replaced_by`, `ip`, `user_agent` | IX(`user_id`), UQ(`refresh_hash`) |
| `password_reset_tokens` | `user_id`, `token_hash`, `expires_at`, `used_at` | UQ(`token_hash`) |
| `auth_events` | `id`, `user_id` null, `login_id_attempted`, `event ENUM(LOGIN_OK,LOGIN_FAIL,LOCKED,LOGOUT,REFRESH,REFRESH_REUSE,PASSWORD_CHANGED,RESET_REQUESTED,RESET_DONE,SESSION_REVOKED)`, `ip`, `user_agent`, `request_id`, `created_at` | IX(`user_id`,`created_at`), IX(`event`,`created_at`) |

### 3.2 Members and CRM
| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `member_code_sequences` | `prefix`, `next_value` | PK(`prefix`) — row-locked for Member ID generation |
| `members` | `id`, `user_id`, `member_code`, `full_name`, `phone_e164`, `email`, `date_of_birth`, `gender`, `joined_on DATE`, `status ENUM(ACTIVE,SUSPENDED,ARCHIVED)`, `created_by`, `updated_by`, `archived_at`, `version` | UQ(`member_code`), UQ(`phone_e164`) (duplicate prevention), IX(`full_name`), IX(`status`) |
| `member_notes` | `member_id`, `body`, `visibility ENUM(STAFF,MANAGER)`, `created_by` | IX(`member_id`,`created_at`) |
| `enquiries` | `id`, `full_name`, `phone_e164`, `email`, `source ENUM(WEBSITE,WALK_IN,PHONE,REFERRAL,SOCIAL)`, `interested_plan_id`, `message`, `status ENUM(NEW,CONTACTED,FOLLOW_UP,CONVERTED,LOST)`, `assigned_to`, `next_follow_up_at`, `converted_member_id` | IX(`status`,`next_follow_up_at`), IX(`phone_e164`) |
| `enquiry_events` | `enquiry_id`, `from_status`, `to_status`, `note`, `actor_id` | IX(`enquiry_id`) |

### 3.3 Plans and memberships
| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `membership_plans` | `id`, `code` (MONTHLY…), `name`, `duration_days`, `price DECIMAL(12,2)` (GST-inclusive total), `tax_rate DECIMAL(5,2)`, `tax_inclusive`, `sac_code`, `features JSON` (string array, display only), `is_active`, `display_order`, `is_popular`, `version` | UQ(`code`) |
| `memberships` | `id`, `member_id`, `plan_id`, **snapshot:** `plan_code`, `plan_name`, `plan_duration_days`, `price_paid DECIMAL(12,2)`; `start_date DATE`, `end_date DATE`, `status ENUM(PENDING,ACTIVE,FROZEN,EXPIRED,SUPERSEDED,CANCELLED)`, `kind ENUM(NEW,RENEWAL,UPGRADE,DOWNGRADE,CORRECTION)`, `renewal_request_id`, `previous_membership_id`, `frozen_days_total` | UQ(`renewal_request_id`) — one membership per paid request; IX(`member_id`,`status`,`end_date`), IX(`end_date`,`status`) for expiry job |
| `membership_events` | `membership_id`, `event` (ACTIVATED, FROZEN, UNFROZEN, EXPIRED, SUPERSEDED, CANCELLED, CORRECTED), `from_status`, `to_status`, `effective_date`, `reason`, `actor_id` | IX(`membership_id`) |
| `membership_freezes` | `membership_id`, `start_date`, `end_date`, `reason`, `status ENUM(REQUESTED,APPROVED,REJECTED,CANCELLED)`, `requested_by`, `decided_by`, `decided_at`, `decision_note` | IX(`membership_id`,`status`); overlap check under a membership row lock |
| `scheduled_plan_changes` | `member_id`, `from_membership_id`, `to_plan_id`, `kind ENUM(DOWNGRADE)`, `effective_date`, `status ENUM(PENDING,APPLIED,CANCELLED)`, `requested_by`, `cancelled_by`, `reason` | at most one PENDING per member (generated guard column + UQ) |
| `renewal_requests` | `id`, `public_id CHAR(26)`, `member_id`, `plan_id`, `kind`, `quoted_amount DECIMAL(12,2)`, `quoted_start_date`, `channel ENUM(ONLINE,COUNTER)`, `status ENUM(OPEN,PAID,EXPIRED,CANCELLED)`, `expires_at`, `idempotency_key` | UQ(`member_id`,`idempotency_key`), IX(`status`,`expires_at`) |

### 3.4 Payments and finance
| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `payments` | `id`, `public_id`, `member_id`, `renewal_request_id`, `channel ENUM(ONLINE,COUNTER)`, `method`, `amount DECIMAL(12,2)`, `currency`, **tax snapshot:** `tax_rate`, `taxable_value`, `cgst`, `sgst`, `igst`; `status` (state machine §4.1), `provider`, `provider_order_id`, `provider_payment_id`, `collected_by` (staff), `collected_at`, `external_reference`, `receipt_number`, `failure_code`, `failure_reason`, `version` | UQ(`provider`,`provider_order_id`), UQ(`provider`,`provider_payment_id`), UQ(`receipt_number`), UQ(`renewal_request_id`, `status_captured_guard`)\* |
| `payment_attempts` | `payment_id`, `attempt_no`, `status`, `provider_payload_hash`, `error` | separates attempts from confirmed collections |
| `payment_webhook_events` | `provider`, `provider_event_id`, `event_type`, `signature_valid`, `received_at`, `processed_at`, `processing_status ENUM(RECEIVED,PROCESSED,IGNORED,FAILED)`, `error`, `payload_redacted JSON` | UQ(`provider`,`provider_event_id`) — duplicate webhooks are no-ops |
| `refunds` | `payment_id`, `requested_amount`, `approved_amount`, `reason`, `method` (counter refunds), `status ENUM(REQUESTED,APPROVED,PROCESSING,COMPLETED,FAILED,REJECTED)`, `requested_by`, `approved_by` (≠ `requested_by`), `credit_note_number`, `provider_refund_id`, `idempotency_key` | UQ(`provider_refund_id`), UQ(`credit_note_number`), UQ(`payment_id`,`idempotency_key`) |
| `document_sequences` | `series` (`RECEIPT`, `CREDIT_NOTE`), `financial_year` (`2026-27`), `next_value` | PK(`series`,`financial_year`) — row-locked when numbering |
| `financial_adjustments` | `type`, `amount`, `reason` (required), `related_payment_id`, `approved_by`, `journal_entry_id` | |
| `ledger_accounts` | `code`, `name`, `type ENUM(ASSET,LIABILITY,EQUITY,INCOME,EXPENSE)` | UQ(`code`) |
| `journal_entries` | `id`, `entry_date`, `description`, `source_type`, `source_id`, `status ENUM(POSTED,REVERSED)`, `reversal_of_id`, `posted_by` | UQ(`source_type`,`source_id`,`purpose`) — one posting per source event |
| `journal_lines` | `journal_entry_id`, `account_id`, `debit DECIMAL(14,2)`, `credit DECIMAL(14,2)` | CHECK(`debit >= 0 AND credit >= 0 AND (debit = 0 OR credit = 0)`); balance enforced in the service inside the posting transaction |
| `cash_register_sessions` | `opened_by`, `opened_at`, `opening_float`, `closed_by`, `closed_at`, `expected_cash`, `counted_cash`, `variance`, `variance_reason` | only one OPEN session per register |
| `daily_reconciliations` | `business_date`, `online_expected`, `online_settled`, `gateway_fees`, `cash_expected`, `cash_counted`, `status`, `discrepancy_notes` | UQ(`business_date`) |
| `gateway_settlements` | `provider_settlement_id`, `amount`, `fees`, `tax`, `settled_at` | UQ(`provider_settlement_id`) |

\* MySQL has no partial unique index; "at most one captured payment per renewal request" is enforced by a generated column (`captured_guard = IF(status='CAPTURED', renewal_request_id, NULL)`) with a unique index.

### 3.5 Operations, content and platform
| Table | Purpose / key constraints |
| --- | --- |
| `attendance_records` | `member_id`, `business_date`, `check_in_at`, `check_out_at`, `method ENUM(MANUAL,QR,BIOMETRIC,RFID)`, `recorded_by`, `status ENUM(ACCEPTED,CORRECTED,VOIDED)`; generated `open_guard` + UQ to block a second open check-in; IX(`business_date`) |
| `attendance_rejections` | `member_code_attempted`, `member_id`, `reason ENUM(NO_ACTIVE_MEMBERSHIP,FROZEN,SUSPENDED,UNKNOWN_MEMBER,DUPLICATE)`, `recorded_by` |
| `trainers` | profile, `specialization`, `experience_years`, `rating`, `photo_object_key`, `is_published`, `display_order`, `user_id` (optional staff link) |
| `trainer_availability` | `trainer_id`, `weekday`, `start_time`, `end_time` |
| `trainer_bookings` | `trainer_id`, `member_id`, `starts_at`, `ends_at`, `status ENUM(BOOKED,RESCHEDULED,CANCELLED,COMPLETED,NO_SHOW)`, `created_by`, `cancelled_by`, `cancel_reason`; overlap prevented by locking the trainer row (`SELECT … FOR UPDATE`) and checking overlaps in the same transaction |
| `gallery_items` / `achievements` / `achievers` | public content with `status ENUM(DRAFT,PUBLISHED,ARCHIVED)`, `display_order`, `object_key` |
| `media_uploads` | `object_key`, `content_type`, `size_bytes`, `status ENUM(PENDING,CONFIRMED,DELETED)`, `uploaded_by` |
| `inventory_products`, `inventory_movements`, `suppliers`, `inventory_sales` | optional module; stock = sum of movements; movements are append-only |
| `expense_categories`, `expenses` | `amount`, `category_id`, `paid_via`, `status ENUM(SUBMITTED,APPROVED,REJECTED,PAID)`, `approved_by` |
| `notification_logs` | `channel`, `template`, `recipient_masked`, `status`, `provider_message_id`, `error`, `attempts` |
| `audit_logs` | §5 |
| `outbox_events` | `id CHAR(36)`, `topic`, `aggregate_type`, `aggregate_id`, `payload JSON`, `status ENUM(PENDING,DISPATCHED,FAILED)`, `attempts`, `available_at` |
| `integration_events` | outbound calls to providers: `provider`, `operation`, `status`, `latency_ms`, `error` |
| `scheduled_job_runs` | `job_name`, `run_key` (e.g. `expiry:2026-10-21`), `status`, `started_at`, `finished_at`, `error` — UQ(`job_name`,`run_key`) makes daily jobs idempotent |
| `app_settings` | `key`, `value JSON`, `description`, `updated_by` — UQ(`key`) |

### 3.6 Retention (proposed)
| Records | Retention |
| --- | --- |
| Payments, refunds, journal entries, receipts | 8 years (Indian books-of-account requirement); never hard-deleted |
| Memberships, attendance | Life of membership + 3 years, then anonymise attendance |
| Audit logs | 7 years for financial/permission events; 2 years for content events |
| auth_events | 1 year |
| Webhook payloads (redacted) | 180 days |
| Technical logs | 30 days in log storage |
| Enquiries never converted | 2 years, then deleted |

---

## 4. Workflows and state machines

### 4.1 Payment states
```
            create order                    webhook payment.captured / staff confirm
 (none) ─────────────► CREATED ─────────────────────────────────────────────► CAPTURED
                          │  webhook payment.failed                              │
                          ├──────────────────────────► FAILED (retry = new attempt)
                          │  request expired                                     │ refund
                          └──────────────────────────► EXPIRED                   ▼
                                                              PARTIALLY_REFUNDED / REFUNDED
```
- Counter payments are created directly as `CAPTURED` by a user holding `payments.counter.confirm`, inside the same transaction that activates the membership.
- Transitions are applied with `UPDATE … WHERE id = ? AND status IN (allowed)`; 0 rows affected = already processed (idempotent).
- Out-of-order webhooks: `payment.failed` arriving after `CAPTURED` is recorded and ignored; `CAPTURED` always wins.

### 4.2 Membership states
```
PENDING ──activate──► ACTIVE ──end_date passes──► EXPIRED
                        │ ▲
                 freeze │ │ unfreeze (end_date += frozen days)
                        ▼ │
                       FROZEN
ACTIVE ──upgrade activated──► SUPERSEDED     ACTIVE/PENDING ──staff cancel (reason)──► CANCELLED
```
A renewal paid before expiry creates a second membership in `PENDING` with `start_date = current.end_date + 1`; the daily job activates it on its start date.

### 4.3 Online renewal (member)
1. `POST /api/v1/me/renewal-requests {planId, idempotencyKey}` → server quotes amount from the plan and start date from A3/A4, returns `requestId`.
2. `POST /api/v1/me/renewal-requests/{id}/checkout` → server creates the Razorpay order (amount from the request, never from the client) and returns `{orderId, keyId, amount}` for Razorpay Checkout.
3. Razorpay → `POST /api/v1/webhooks/razorpay` (raw-body HMAC-SHA256 verified). In **one transaction**: insert webhook event (unique) → mark payment `CAPTURED` → mark request `PAID` → create membership (unique on request) → write audit + outbox (`payment.captured`).
4. Outbox relay → ledger posting, receipt notification.
5. Frontend polls `GET /api/v1/me/renewal-requests/{id}` until `PAID`. The Checkout success callback is only a hint and is verified server-side too.

### 4.4 Counter renewal (staff)
`POST /api/v1/admin/members/{memberCode}/counter-payments {planId, method, amountReceived, reference?, idempotencyKey}` — requires `payments.counter.confirm`; amount must equal the plan price (differences need `payments.adjust` + reason); one transaction activates the membership, allocates a receipt number and writes audit + outbox.

---

## 5. Audit strategy
- `audit_logs`: `id CHAR(36)`, `occurred_at`, `actor_type ENUM(USER,SYSTEM)`, `actor_user_id`, `action` (`member.created`, `payment.captured`, `role.permission_granted`…), `entity_type`, `entity_id`, `before JSON`, `after JSON`, `reason`, `request_id`, `module`, `ip`, `user_agent`.
- Written by `AuditService.record(manager, event)` using the **same `EntityManager`** as the business change, so it commits or rolls back with it.
- `before`/`after` pass through a redactor (deny-list: `password*`, `*token*`, `secret`, `signature`, card data) and an allow-list per entity.
- The application DB user has `INSERT, SELECT` only on `audit_logs` (no `UPDATE/DELETE`) — enforced by a migration-provided GRANT script. Optional hash chain (`prev_hash`, `hash`) for tamper evidence.
- Distinct from technical logs (pino → stdout) and auth_events (security stream).

---

## 6. Permission matrix

| Permission | Admin | Staff | Member |
| --- | --- | --- | --- |
| `members.read`, `members.create`, `members.update` | ✓ | ✓ | own profile only (`/me`) |
| `members.suspend`, `members.archive` | ✓ | | |
| `member_notes.read`, `member_notes.write` | ✓ | ✓ | |
| `plans.manage` | ✓ | | read public |
| `memberships.read` | ✓ | ✓ | own |
| `memberships.freeze`, `memberships.cancel`, `memberships.correct` | ✓ | | |
| `payments.read` | ✓ | ✓ | own |
| `payments.counter.confirm` | ✓ | ✓ | |
| `payments.adjust`, `refunds.request` | ✓ | | |
| `refunds.approve` (never on own request) | ✓ | | |
| `memberships.schedule_change` (cancel/modify pending downgrades) | ✓ | ✓ | request own downgrade |
| `freezes.request` / `freezes.approve` | ✓ / ✓ | ✓ / | request own, if enabled |
| `reconciliation.manage`, `cash_sessions.manage` | ✓ | ✓ (open/close own session) | |
| `ledger.read`, `reports.financial` | ✓ | | |
| `attendance.record` | ✓ | ✓ | |
| `attendance.correct` | ✓ | | |
| `trainers.manage`, `bookings.manage` | ✓ | ✓ | book/cancel own |
| `content.manage` (gallery, achievements) | ✓ | ✓ | |
| `enquiries.manage` | ✓ | ✓ | |
| `inventory.manage`, `expenses.submit` | ✓ | ✓ | |
| `expenses.approve` | ✓ | | |
| `users.manage`, `roles.manage` | ✓ | | |
| `audit.read` | ✓ | | |
| `settings.manage` | ✓ | | |

Roles are data (seeded), so the gym can add e.g. a *Front Desk* role without code changes. The first administrator is created by `npm run setup:admin` (interactive CLI, refuses to run if an admin exists).

---

## 7. API surface (all under `/api/v1`)

| Group | Endpoints |
| --- | --- |
| Health | `GET /health/live`, `GET /health/ready` |
| Auth | `POST /auth/member/login`, `POST /auth/staff/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/password/change`, `POST /auth/password/reset-request`, `POST /auth/password/reset` |
| Public | `GET /public/plans`, `GET /public/trainers`, `GET /public/gallery`, `GET /public/achievements`, `POST /public/enquiries` |
| Member self | `GET /me`, `GET /me/memberships`, `GET /me/payments`, `GET /me/payments/{id}/receipt`, `GET /me/attendance`, `POST /me/renewal-requests`, `POST /me/renewal-requests/{id}/checkout`, `GET /me/renewal-requests/{id}`, `GET/POST/DELETE /me/bookings` |
| Admin members | `GET/POST /admin/members`, `GET/PATCH /admin/members/{code}`, `POST /admin/members/{code}/suspend|reactivate|archive`, `GET/POST /admin/members/{code}/notes`, `GET /admin/members/{code}/timeline`, `POST /admin/members/{code}/reset-credentials` |
| Plans & memberships | `GET/POST/PATCH /admin/plans`, `POST /admin/memberships/{id}/freeze|unfreeze|cancel|correct` |
| Payments | `POST /admin/members/{code}/counter-payments`, `GET /admin/payments`, `POST /admin/payments/{id}/refunds`, `POST /admin/refunds/{id}/approve|reject`, `POST /admin/financial-adjustments`, `POST /webhooks/razorpay` |
| Finance | `POST /admin/cash-sessions/open|close`, `GET /admin/reconciliations`, `GET /admin/ledger/accounts`, `GET /admin/ledger/entries`, `GET /admin/reports/financial-summary?period=` |
| Attendance | `POST /admin/attendance/check-in`, `POST /admin/attendance/{id}/check-out`, `POST /admin/attendance/{id}/correct`, `GET /admin/attendance?date=`, `GET /admin/reports/attendance` |
| Trainers | `GET/POST/PATCH /admin/trainers`, `PUT /admin/trainers/{id}/availability`, `GET/POST/PATCH /admin/bookings` |
| Content | `POST /admin/media/upload-url`, `POST /admin/media/{id}/confirm`, `GET/POST/PATCH/DELETE /admin/gallery`, `…/admin/achievements` |
| Enquiries | `GET/PATCH /admin/enquiries`, `POST /admin/enquiries/{id}/convert` |
| Dashboard & audit | `GET /admin/dashboard`, `GET /admin/audit-logs`, `GET /admin/security-events`, `GET /admin/jobs/failed` |
| Optional | `…/admin/inventory/*`, `…/admin/expenses/*` |

Conventions: list endpoints take `page`, `pageSize` (≤100), `sort`, filters; responses `{ data, meta: { page, pageSize, total } }`. Errors: `{ statusCode, error, message, details?, requestId }`. Mutating money/membership endpoints require an `Idempotency-Key` header or body field.

---

## 8. Roadmap

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| **1 — Foundation** ✅ | NestJS 12 strict TS, validated config, MySQL + TypeORM migrations, Swagger, global validation + error format, pino logs with request IDs and redaction, Helmet, CORS allowlist, throttling, health checks, `app_settings` migration, Jest unit + e2e harness | `npm test`, `npm run test:e2e`, migrations from clean DB — see `02-phase-1-report.md` |
| **2 — Identity & access** ✅ | users, roles, permissions, sessions, member/staff login, refresh rotation, lockout, auth_events, `setup:admin` CLI, audit writer | e2e: login, refresh reuse, lockout, permission denial |
| **3 — Members, plans, memberships** ✅ | Member ID generator, member CRUD + notes + timeline, plans + seed, membership lifecycle, renewal quotes, expiry job | tests: renewal before/after expiry, inclusive dates, full-price upgrade, concurrent renewals |
| 4 — Payments & ledger | Razorpay adapter, orders, webhooks, counter payments, receipts, refunds, adjustments, ledger posting, outbox relay | tests: signature, duplicate/out-of-order webhooks, ledger balance, rollback |
| 5 — Operations | attendance, trainers + bookings, enquiries, content + presigned media, notifications | |
| 6 — Finance ops & reports | cash sessions, reconciliation, settlements, dashboard, financial summaries, exports | reports reconcile to source rows |
| 7 — Optional | inventory, expenses | |
| 8 — Integrate & harden | frontend integration doc + changes, backup/restore runbook, deployment guide, load and security review | Definition of Done §14 |
