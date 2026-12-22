# Phase 2 Progress Tracker — Authentication, Sessions & Admin Access

**Branch:** `feature/phase-2-auth`  
**Design:** [docs/design/phase-2-auth.md](design/phase-2-auth.md) (ADR-011, ADR-012)  
**Plan:** [docs/superpowers/plans/phase-2-auth.md](superpowers/plans/phase-2-auth.md)

## Summary

| #   | Task                                                | Status | Commit    | Notes                                                       |
| :-- | :-------------------------------------------------- | :----- | :-------- | :---------------------------------------------------------- |
| 0   | Review fixes + Phase 2 docs & tracker               | Done   | `8afc8e1` | Folded review findings into design & plan                   |
| 1   | Tables, test DB & Better Auth Prisma 7 proof        | Done   | `a91bfcd` | 5/5 proof tests pass, 0 schema drift                        |
| 2   | Secrets & environment config (`@aura/config`)       | Done   | `817a49a` | Versioned `STAFF_AUTH_SECRET`, `OUTBOX_ENCRYPTION_KEY`      |
| 3   | Encrypted outbox, relay & email worker              | Done   | `fb6b23c` | AES-256-GCM + HKDF, `error-handler.ts` redaction            |
| 4   | Customer auth API, `/me`, rate limit & origin check | Done   | `cbb046b` | `aec_cust`, `SameSite=Lax`, OpenAPI `/me`                   |
| 5   | Admin login, mandatory MFA, audit helper & CLI      | Done   | `19e7e13` | `aec_admin`, TOTP replay guard, fail-closed `mfaVerifiedAt` |
| 6   | Admin route protection (`createAdminRouter`)        | Done   | `b99c33c` | `requireStaff`, `requireRecentMfa`, `/admin/me`             |
| 7   | Admin account management & audit log API            | Done   | `8d14ec6` | `FOR UPDATE` last-admin check, cursor pagination            |
| 8   | Storefront auth screens                             | Done   | `b40f037` | Login, register, verify, forgot/reset, account              |
| 9   | Admin login & MFA screens                           | Done   | `bada2fb` | Login, MFA, setup QR, backup codes, step-up dialog          |
| 10  | CI, docs & full verification report                 | Done   | Commit 11 | Dual test DBs in CI, ADR-governed docs, full suite green    |

**Completed:** 10 / 10 tasks (100%)

## Review Issues Folded Into Plan

- [x] `apps/api/src/middleware/error-handler.ts` logs `req.originalUrl` — added to Task 3 query-string stripping
- [x] Rewrite email verification / reset / invite URLs from raw token to frontend origins (no API link, no double encoding)
- [x] Fail closed (`500`, strip `Set-Cookie`) if `mfaVerifiedAt` update fails in Task 5 `after` hook
- [x] Explicitly add `better-auth@1.7.31` to `apps/api/package.json` and re-export `type { Redis }` from `@aura/queue`
- [x] Set `Cache-Control: no-store` explicitly on `mountAuth`, `/me`, `createAdminRouter`, and auth/admin errors
- [x] Document host-only cookies on API origin (no wildcard `Domain=.auraelite.in`)
- [x] Confirm TOTP replay guard runs on initial enrolment confirmation too
- [x] Re-export `StaffStatus` from `@aura/db`; document `TRUNCATE ... CASCADE` in `truncateAll`
- [x] Check every parsed `STAFF_AUTH_SECRET` version against sample-value pattern and uniqueness
- [x] Register `/me` and `/admin/me` in `createOpenApiDocument()`
- [x] Remove unused `X-CSRF-Token` from `cors.allowedHeaders` in `apps/api/src/app.ts`
- [x] Update existing `packages/config/src/index.test.ts` instead of creating anew
- [x] Align design Section 10 doc-update timing with Task 10

## Detailed Checklist

### Task 1 — Tables, test DB & Better Auth proof

- [x] Add models (`User`, `Session`, `Account`, `Verification`, `StaffUser`, `StaffSession`, `StaffAccount`, `StaffVerification`, `StaffTwoFactor`, `AuditLog`) + `StaffStatus`
- [x] Generate migration with email `CHECK` constraints & `audit_logs` append-only trigger
- [x] Export `StaffStatus` from `@aura/db` and `type { Redis }` from `@aura/queue`
- [x] Add `prepareTestDatabase` & `truncateAll` (`@aura/db/testing`) + API Vitest harness
- [x] Install `better-auth@1.7.31` in `@aura/api` and verify proof tests on real Postgres
- [x] `pnpm --filter @aura/db db:check-drift` exits 0

### Task 2 — Secrets & environment config

- [x] Update `packages/config/src/index.ts` and `index.test.ts`
- [x] Update `.env.example` and `apps/api/src/app.test.ts`
- [x] Verify `@aura/config` tests pass

### Task 3 — Encrypted outbox, relay & email worker

- [x] `packages/queue/src/sealed-payload.ts` + tests
- [x] `packages/email-templates/src/auth.ts` + tests
- [x] Logger redaction + query-string stripping in `pinoHttp` and `error-handler.ts` + tests
- [x] Worker outbox relay (`FOR UPDATE SKIP LOCKED`), `SmtpEmailSender`, `ResendEmailSender` + integration tests

### Task 4 — Customer auth API

- [x] `AuthEmailEvent` & auth error codes in `@aura/contracts`
- [x] `customer-auth.ts`, `auth-email.ts`, `password.ts`, `mount-auth.ts`
- [x] `origin-check.ts`, `rate-limit.ts`, `require-customer.ts`, `/me` module
- [x] Wire into `app.ts` (before `express.json()`, clean `X-CSRF-Token` from CORS) & OpenAPI `/me`
- [x] Integration tests pass

### Task 5 — Admin login, MFA, audit helper & CLI

- [x] `staff-auth.ts`, `totp-guard.ts`, `audit.service.ts`, `staff-account.service.ts`
- [x] `admin:create` and `admin:reset-mfa` CLI scripts
- [x] Integration tests pass (including replay on enrolment & fail-closed `mfaVerifiedAt`)

### Task 6 — Admin route protection

- [x] `require-staff.ts` & `createAdminRouter` + `GET /admin/me` + OpenAPI
- [x] Integration tests pass

### Task 7 — Admin account management & audit log API

- [x] `packages/contracts/src/staff/index.ts` + OpenAPI
- [x] `staff` & `audit` routes/controllers/services/repositories
- [x] Integration tests pass (concurrency, rollback, secret redaction)

### Task 8 — Storefront auth screens

- [x] `packages/ui` (`TextField`, `FormMessage`), `packages/api-client/src/auth-error.ts` + tests
- [x] Storefront `(auth)` pages + `/account` page
- [x] Lint/typecheck/build pass (browser journey deferred to local run verification — no `.env` present yet)

### Task 9 — Admin login & MFA screens

- [x] `StaffGuard`, `useStepUp` (reusable component — not yet wired into an admin action screen in Phase 2), `(auth)` pages + home page
- [x] Lint/typecheck/build pass (browser journey & step-up dialog wiring deferred until admin mutation screens arrive in Phase 3+)

### Task 10 — CI, docs & phase report

- [x] Map every design section 3 row to passing tests
- [x] Dual test DBs in `.github/workflows/ci.yml`
- [x] Update `AGENTS.md` + docs per design Section 10 + `docs/PROGRESS.md`
- [x] Full check: `format:check && lint && typecheck && test && build && audit`
- [x] Phase 2 completion report
