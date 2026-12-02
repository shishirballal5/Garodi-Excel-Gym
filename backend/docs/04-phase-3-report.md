# Phase 3 Report — Members, Plans and Memberships

Date: 2026-10-22 · Status: **complete**, verified against MySQL 9.7 and Redis on macOS; migrations applied to the dev database.

## What was built

| Area | Behaviour |
| --- | --- |
| Plans (R6) | Admin-editable: name, price, duration, GST rate, inclusive/exclusive, SAC code, features, availability, "Best Value", display order. **Optimistic locking**: an edit sends the version it loaded, and a concurrent edit gets 409. Every edit is audited with before/after values and a reason. Plans that were ever sold can only be deactivated. Seeded: Monthly ₹900/30d, Quarterly ₹2,500/90d, Half-Yearly ₹4,500/180d, Annual ₹8,000/365d, 18% GST-inclusive, SAC 999723. |
| GST (R1) | `computeGst()` in integer paise: inclusive → taxable = round(total ÷ 1.18), GST = total − taxable; CGST = ⌊GST ÷ 2⌋, SGST = rest; IGST for inter-state. Parts always sum exactly to the total (checked for thousands of amounts). Every membership snapshots its tax rate. |
| Members | Server-generated Member IDs (`GEG001`, `GEG002` …) from a locked sequence, with no gaps or duplicates under concurrency. A login is created with a one-time temporary password, shown once. Duplicate prevention by **normalised phone** (any format of the same number) and email. Search by name, ID or phone; filters for account state, membership state and "expiring within N days"; sorting and paging. Optimistic-locked edits audit only the changed fields. Suspend/reactivate (disables login and signs out immediately). Archive (refused while a membership is live; history kept). Staff notes (text kept out of the audit log). Activity timeline. |
| Membership rules | Pure, unit-tested functions (`membership-rules.ts`). Inclusive end dates. First purchase → NEW from today. Renewal before expiry → starts the day after the last live membership ends. Renewal after expiry → starts on the activation date. A higher-priced plan offers **two options**: extend after the current one, or an **immediate full-price UPGRADE** that supersedes the current one with no credit (the quote shows the forfeited days). A lower-priced plan → **DOWNGRADE** from the day after the current one ends (R2). A stale ACTIVE row past its end date counts as expired even before the daily job runs. |
| Purchases | `MembershipsService.activatePurchase()`: the single entry point Phase 4 payments will call after verifying a payment. It is not exposed over HTTP. It takes the member row lock, then a **locking read** of the member's memberships; it is idempotent per payment reference, checks the amount equals the full plan price, snapshots plan name/duration/price/tax, supersedes on upgrade, links paid downgrades, and records events and audit. |
| Quotes | `GET /admin/members/{code}/quote?planId=` and `GET /me/quote?planId=` return the available options with dates, full price and GST breakdown. |
| Freezes (R3) | Refused (409 `FREEZES_DISABLED`) until an admin sets `membership.freeze_enabled = true` **and** a `membership.freeze_max_days`. Request → approve/reject (`freezes.approve`), or cancel. Must fall inside the membership; no overlaps; total ≤ maximum. **Only approval moves the end date**, recorded as a `FREEZE_APPROVED` event with before/after dates. Cancelling an approved freeze before it starts restores the date. The daily job sets FROZEN and ACTIVE on the freeze dates. |
| Downgrades (R2) | Scheduled as a PENDING plan change effective the day after the current membership ends; one pending change per member (DB-enforced). Staff can modify or cancel it (audited); the member can cancel their own. Paying for it creates the next membership, which starts on the transition date, when the change becomes APPLIED. |
| Corrections | Import a membership the member already had before go-live (`memberships.correct`, reason, idempotent import key, overlap check). End-date correction with a mandatory reason and before/after audit. Cancellation with a reason (refunds are a separate payment action in Phase 4). |
| Daily job | `MembershipDailyJob.run(date)`: activates due memberships, applies paid downgrades, starts/ends freezes, expires memberships. Runs once per business date (`scheduled_job_runs`), takes over FAILED or stale runs, and every transition is conditional on the current status, so retries are safe. Each transition writes a membership event and a SYSTEM audit entry. Scheduled by **BullMQ** at 00:05 Asia/Kolkata, with a catch-up run at startup and 5 retries with exponential backoff. Manual trigger: `POST /admin/jobs/membership-daily/run`; history: `GET /admin/jobs/runs`. |
| Member self-service | `/me`, `/me/memberships`, `/me/quote`, `/me/freezes`, `/me/plan-changes`. The member is always resolved from the session, never from a client-supplied ID; requests for another member's membership return 404. |

## Frontend connected in this phase

- **Admin › Members** is live: search, paging, membership and account status, and **Add Member**, which shows the generated Member ID and one-time password once. While the database has no members, faded rows marked "Sample" show how the list will look.
- **Admin › Plans** (new, `plans.manage`): live plan cards with GST breakdown; create and edit with a required reason. A stale edit is reported instead of overwriting.
- **Join Us** page loads plans from the API, so admin price edits appear on the website; it falls back to the built-in list if the API is unreachable.
- The "Sample data" banner now appears only on sections that are still sample (Overview, Trainers, Payments, Gallery).

Browser-tested on a separate stack (temporary DB, ports 3201/4011) so your database was not touched: empty state → add member → credentials dialog → sample rows replaced; duplicate phone in another format → "Another member (GEG001) already uses this phone"; plan price edit → Join Us shows the new price.

## Tests

| Suite | Result |
| --- | --- |
| Unit | **86 passed**: adds GST (all seeded plans, exactness, IGST, exclusive), membership rules (10 cases incl. forfeited days), phone normalisation (15), scheduler connection parsing |
| E2E | **79 passed**: adds **28 members/plans/memberships tests** with a pinned business clock |
| Type-check | clean (backend `src` and `test`, frontend) |

## Bugs the new tests caught (fixed)

| Bug | Cause | Fix |
| --- | --- | --- |
| Two concurrent purchases for one member both became the "first" (NEW) membership | MySQL REPEATABLE READ: after waiting for the member lock, the second transaction still read its snapshot from **before** the lock and missed the first insert | All checks made under the member lock now use **locking reads** (`FOR UPDATE`), which always see the latest committed rows. A test proves exactly one succeeds. |
| Parallel member registrations failed with 500 errors | A locking uniqueness check on not-yet-existing phone/email values took gap locks that deadlocked concurrent inserts | Take the Member ID sequence lock first (serialises registration); uniqueness check is a plain read; the unique indexes are the final guard and map to a clean 409 |
| Daily-job claim could misjudge "already done" vs "new" | mysql2 reports found rows as affected for `ON DUPLICATE KEY UPDATE` | Explicit insert, then a conditional takeover update |

## New/changed configuration

- `JOBS_ENABLED` (default `true`; `false` in `.env.test`, where tests call the job directly).
- Migration `1792627200000-CreateMembersPlansMemberships`, plus plan seeding in `npm run seed`. Both are applied to your dev database `garodi_gym`, and today's daily run is recorded there.

## Decisions to confirm

1. **Upgrade timing:** the system **offers** "extend after current" or "upgrade now" for a pricier plan, rather than always upgrading immediately, so nobody forfeits days by accident. Tell me if you want upgrades to always be immediate.
2. **GST rounding** (nearest paisa; CGST takes the lower half-paisa) is still pending your accountant's confirmation.
3. **Downgrade payment:** a scheduled downgrade still has to be paid for (normally just before it starts). If it's unpaid when the current membership ends, it stays PENDING and the member's membership simply expires.

## Not done yet

- Payments (online and counter), receipts, refunds and ledger: Phase 4. Until then, memberships are created only through `activatePurchase` (tests) or the audited **import** of pre-existing memberships.
- A settings API (enable freezes, business details): freezes are switched on by updating `app_settings` directly for now. Planned with Phase 6 admin tooling.
- The member portal pages (`/member`) are not yet connected to `/me`. That's the next frontend step, with Phase 4 payments.
