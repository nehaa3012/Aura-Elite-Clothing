# Phase 2 Authentication, Sessions & Admin Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Customers can sign up, verify, log in and reset passwords. Admins can log in with mandatory MFA and manage the store.

**Architecture:** Two independent Better Auth instances run inside `apps/api`, with separate tables, cookies and secrets. There are only two account types: customer and admin (called "staff" in code and tables). Every admin has full access. Our own code adds the admin MFA rule, rate limits, origin checks and the audit log. Auth emails go through encrypted `outbox_events` rows that `apps/worker` sends.

**Tech Stack:** Better Auth 1.7.31, Express 5, Prisma 7, PostgreSQL 17, Redis 7, BullMQ 6, Zod 4, Next.js 16, Vitest + Supertest.

**Spec:** [docs/design/phase-2-auth.md](../../design/phase-2-auth.md) (approved), ADR-011, ADR-012.

## Global Constraints

- `better-auth` is pinned to exactly `1.7.31` (installed in `@aura/api`, `@aura/storefront`, and `@aura/admin`). Other new packages: `nodemailer` (worker, SMTP) and `qrcode` (admin, MFA enrolment), plus `@types/qrcode` and `vitest` as dev dependencies where missing. Verify exact resolved versions and bundled types during install (`pnpm audit --audit-level=high` must pass). Nothing else.
- Re-export the `Redis` type from `@aura/queue` so `@aura/api` does not import `ioredis` directly under strict pnpm isolation.
- Argon2id everywhere: `memoryCost: 19456, timeCost: 2, parallelism: 1`.
- All ids are UUIDv7 from `generateUuidV7()` in `@aura/utils`.
- Customer: `/api/v1/auth/*`, prefix `aec_cust`, `CUSTOMER_AUTH_SECRET`, 14 days sliding, `SameSite=Lax`, origin `STOREFRONT_URL`.
- Staff: `/api/v1/admin/auth/*`, prefix `aec_admin`, `STAFF_AUTH_SECRET`, 12 hours not extended, `SameSite=Strict`, origin `ADMIN_URL`.
- Cookies are `HttpOnly`, and `Secure` outside local development.
- Rate limit: 5 per minute per IP + email, in Redis. Recent MFA means within 15 minutes. An authenticator code is claimed for 90 seconds.
- Only the auth routes listed in Tasks 4 and 5 are reachable. Any other Better Auth route returns 404, including ones a future version adds.
- Off: the `bearer` and `admin` plugins, "trust this device", and Better Auth's own rate limiter.
- Passwords are 10–128 characters (plan's call; the spec gives no number).
- Every auth, `/me` and `/admin` response (including auth/admin error responses) sends `Cache-Control: no-store` — set explicitly in `mountAuth`, `/me`, and `createAdminRouter`, since `request-id.ts` does not set it globally — and errors use the `{ error: { code, message, details?, requestId } }` envelope.
- Frontends never import `@aura/db`, `@aura/queue` or `@aura/api`. No secret value is ever committed, logged or written into docs.
- Tests that touch data use real Postgres and Redis, never the development database. API and worker tests run at the same time under Turbo, so each has its own database and Redis index.
- Run package tasks through Turbo (`pnpm turbo run test --filter=<package>`) so workspace dependencies are built first.
- In production the storefront, admin and API must share one parent domain, such as `admin.auraelite.in` and `api.auraelite.in`, or the cookies are not sent. Keep cookies host-only on the API origin (do not set `Domain=.auraelite.in`); cross-subdomain `fetch(..., { credentials: "include" })` works with `SameSite=Strict` because they share one registrable domain.

## Review Focus

1. **Email typed with capitals or spaces** (`Asha@Example.com `): the same account as lowercase, for sign-up, login, reset and rate-limit keys. Task 4.
2. **Spoofed `X-Forwarded-For`**: must not give an attacker a fresh rate-limit bucket. Task 4.
3. **Enrolment code reused straight away for login or step-up**: refused with "wait for the next code", not a generic failure. Task 5.
4. **Disabling the last active admin**: refused, so nobody can lock the business out. Task 7.
5. **Email provider down for a few minutes**: the email still arrives afterwards, and is not sent twice by two workers. Task 3.

## Calls made in this plan

These fill gaps the spec leaves open. Change any of them during review.

| Topic                               | Call                                                                                                                                                                                                                                                                                                                          |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Old secrets                         | `AUTH_SECRET`, `SESSION_SECRET` and `MFA_ENCRYPTION_KEY` are unused, so they are removed                                                                                                                                                                                                                                      |
| Staff secret format                 | `STAFF_AUTH_SECRET` is a versioned list, newest first: `1:<secret>`, later `2:<new>,1:<old>`. It also encrypts MFA secrets, so **removing an old version breaks MFA for every admin enrolled under it**. Adding a new version logs all admins out and keeps MFA working. To only log admins out, delete `staff_sessions` rows |
| New secret                          | `OUTBOX_ENCRYPTION_KEY`, shared by API and worker, encrypts email payloads                                                                                                                                                                                                                                                    |
| Extra rate limit                    | 30 per minute per IP alone, so one IP cannot try one password against many emails                                                                                                                                                                                                                                             |
| Account lockout                     | None on passwords, because it lets an attacker lock a customer out. MFA keeps Better Auth's lock after 10 failures                                                                                                                                                                                                            |
| Admin invites                       | The "set your password" link lasts 24 hours; normal reset links last 1 hour. An expired invite is recovered with "Forgot password"                                                                                                                                                                                            |
| Lost MFA                            | `pnpm admin:reset-mfa --email <email>` covers the case where the only admin loses their phone and backup codes. It needs server access and is audited                                                                                                                                                                         |
| Changing a password while logged in | Not in Phase 2 for either account type; use "Forgot password"                                                                                                                                                                                                                                                                 |
| Account types                       | Customer and admin only. No role or permission tables; any admin can refund, change settings and manage other admins                                                                                                                                                                                                          |
| Profile                             | `GET /me` returns id, name and email only. Addresses and profile editing stay in Phases 4–5                                                                                                                                                                                                                                   |
| Staff management UI                 | API only, because the spec lists no such screen                                                                                                                                                                                                                                                                               |

## File map

| Path                                                                                                | Responsibility                               |
| :-------------------------------------------------------------------------------------------------- | :------------------------------------------- |
| `packages/db/prisma/schema.prisma`, `migrations/*_auth/`                                            | Auth and audit tables                        |
| `packages/queue/src/sealed-payload.ts`                                                              | Encrypt and decrypt outbox payloads          |
| `packages/contracts/src/{auth,staff}/index.ts`                                                      | Schemas for `/me`, staff and audit endpoints |
| `packages/email-templates/src/auth.ts`                                                              | Five auth emails                             |
| `apps/api/src/modules/auth/{customer-auth,staff-auth,password,auth-email,mount-auth,totp-guard}.ts` | Better Auth setup and hooks                  |
| `apps/api/src/middleware/{origin-check,rate-limit,require-customer,require-staff}.ts`               | Access checks                                |
| `apps/api/src/modules/{me,staff,audit}/`                                                            | Route → controller → service → repository    |
| `apps/api/src/cli/{create-admin,reset-admin-mfa}.ts`                                                | First admin and MFA recovery                 |
| `apps/worker/src/{outbox/relay,email/sender,email/processor}.ts`                                    | Relay and sending                            |
| `apps/{storefront,admin}/src/lib/auth-client.ts`, `src/app/**`                                      | Screens                                      |
| `packages/db/src/testing.ts` (export `@aura/db/testing`)                                            | Creates, migrates and resets a test database |
| `apps/{api,worker}/test/global-setup.ts`, `apps/api/test/harness.ts`                                | Per-app test support                         |

---

### Task 1: Tables, test database, and proof that Better Auth works on Prisma 7

The riskiest unknown goes first. **Stop and report if Step 5 cannot pass without changing the spec.**

**Files:**

- Modify: `packages/db/prisma/schema.prisma`, `packages/db/src/index.ts` (re-export `StaffStatus`), `packages/db/package.json`, `packages/queue/src/index.ts` (re-export `type { Redis }`), `apps/api/package.json` (add `better-auth@1.7.31`), `turbo.json`
- Create: `packages/db/prisma/migrations/<timestamp>_auth/migration.sql`, `packages/db/src/testing.ts`, `apps/api/vitest.config.ts`, `apps/api/test/global-setup.ts`, `apps/api/test/harness.ts`
- Test: `apps/api/test/better-auth-prisma.test.ts`

**Interfaces:**

- Produces Prisma models `User`, `Session`, `Account`, `Verification`, `StaffUser`, `StaffSession`, `StaffAccount`, `StaffVerification`, `StaffTwoFactor`, `AuditLog`.
- Produces `prepareTestDatabase(baseUrl: string, name: string): Promise<string>` and `truncateAll(prisma: PrismaClient): Promise<void>` from `@aura/db/testing`.
- Produces `createTestContext(): Promise<{ prisma: PrismaClient; redis: Redis; reset(): Promise<void>; close(): Promise<void> }>`.

- [ ] **Step 1: Create branch `feature/phase-2-auth` from `main`**, then commit the pending design, plan and ADR files there as `docs: add phase 2 design and plan`. Nothing goes straight to `main`.
- [ ] **Step 2: Add the models.** Fields follow Better Auth 1.7.31's core and two-factor schemas in camelCase, mapped to snake_case columns; ids and foreign keys are `@db.Uuid`, dates `Timestamptz(6)`. On top of those:
  - `StaffUser`: `status StaffStatus @default(ACTIVE)` (`ACTIVE`, `DISABLED`), `twoFactorEnabled`
  - `StaffSession`: `mfaVerifiedAt DateTime?`
  - `StaffTwoFactor`: `secret`, `backupCodes`, `userId` (unique), `verified`, `failedVerificationCount`, `lockedUntil`
  - `AuditLog`: `actorStaffId String?` (FK, `RESTRICT`; null means a server command), `action`, `entityType`, `entityId String?`, `beforeJson Json?`, `afterJson Json?`, `ipHash String?`, `requestId String?`, `createdAt`; indexes `(entityType, entityId, createdAt desc)` and `(actorStaffId, createdAt desc)`
  - Sessions and accounts cascade on user delete. `email` and session `token` are unique.
- [ ] **Step 3: Generate the migration with `--create-only`, then append raw SQL:** `CHECK (email = lower(btrim(email)))` on `users` and `staff_users`, and a `BEFORE UPDATE OR DELETE` row trigger on `audit_logs` that raises `audit_logs is append-only`.
- [ ] **Step 4: Build the test support.** `prepareTestDatabase` takes `DATABASE_URL`, swaps the database name, creates it if missing and runs `prisma migrate deploy`. The API uses `aura_elite_api_test` and Redis index 15; the worker (Task 3) uses `aura_elite_worker_test` and index 14. `truncateAll` **throws unless the database name ends in `_test`** and uses `TRUNCATE ... CASCADE` (which bypasses the `BEFORE UPDATE OR DELETE` trigger on `audit_logs`, unlike `DELETE`). Each suite flushes only its own Redis index. Files within a suite run serially (`fileParallelism: false`).
- [ ] **Step 5: Write the proof tests**, building both instances inline on `prismaAdapter(prisma, { provider: "postgresql", transaction: true })`:

```ts
it("stores a customer in users with a UUIDv7 id", async () => {
  expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  expect(await prisma.staffUser.count()).toBe(0);
});
it("stores staff, sessions and two-factor rows only in staff_ tables", async () => {
  expect(await prisma.user.count()).toBe(0);
  expect(await prisma.staffTwoFactor.count()).toBe(1);
});
it("hashes passwords with Argon2id", async () => {
  expect(account.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
});
it("rejects an email with capitals or outer spaces at the database", async () => {
  await expect(insertUserRow("Asha@Example.com")).rejects.toThrow();
  await expect(insertUserRow(" asha@example.com")).rejects.toThrow();
});
it("refuses to update or delete an audit row", async () => {
  await expect(prisma.auditLog.update(anyChange)).rejects.toThrow(/append-only/);
});
```

- [ ] **Step 6: Run** `pnpm turbo run test --filter=@aura/api` (expect PASS) and `pnpm --filter @aura/db db:check-drift` (expect exit 0).
- [ ] **Step 7: Commit** `feat(db): add auth and audit tables`.

### Task 2: Secrets and environment

**Files:** Modify `packages/config/src/index.ts`, `packages/config/src/index.test.ts` (already exists — update it), `.env.example`, `apps/api/src/app.test.ts`

**Interfaces:**

- `ApiEnv` gains `CUSTOMER_AUTH_SECRET` and `OUTBOX_ENCRYPTION_KEY` (each min 32), `STAFF_AUTH_SECRET` (parsed to `{ version: number; value: string }[]`, each value min 32) and `TRUST_PROXY_HOPS: number` (default `0`); loses `AUTH_SECRET`, `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`.
- `WorkerEnv` gains `OUTBOX_ENCRYPTION_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER?`, `SMTP_PASSWORD?`, `EMAIL_FROM`.

- [ ] **Step 1: Write failing tests:** loading throws when `CUSTOMER_AUTH_SECRET`, `OUTBOX_ENCRYPTION_KEY`, and any parsed `STAFF_AUTH_SECRET` version value share a value (message contains `must be different`); `STAFF_AUTH_SECRET` without a version, or with a repeated version, throws; `2:<new>,1:<old>` parses newest first; throws in staging and production when `CUSTOMER_AUTH_SECRET`, `OUTBOX_ENCRYPTION_KEY`, or **any** parsed version value in `STAFF_AUTH_SECRET` matches the sample-value pattern; throws when `EMAIL_PROVIDER=smtp` and `SMTP_HOST` is empty.
- [ ] **Step 2: Run** `pnpm turbo run test --filter=@aura/config`. Expect FAIL.
- [ ] **Step 3: Implement**, and put `local-dev-…-change-me` samples in `.env.example`. Do not edit the developer's `.env` without telling them which keys to add.
- [ ] **Step 4: Run again.** Expect PASS.
- [ ] **Step 5: Commit** `feat(config): add separate customer and staff auth secrets`.

### Task 3: Encrypted outbox, relay and email sending

**Files:**

- Create: `packages/queue/src/sealed-payload.ts` (+ test), `packages/email-templates/src/auth.ts` (+ test), `apps/worker/src/email/sender.ts`, `apps/worker/src/email/processor.ts`, `apps/worker/vitest.config.ts`, `apps/worker/test/global-setup.ts`, `packages/logger/src/index.test.ts`
- Modify: `apps/worker/src/outbox/relay.ts`, `apps/worker/src/index.ts`, `apps/worker/package.json` (`nodemailer`), `packages/logger/src/index.ts`, `apps/api/src/app.ts`, `apps/api/src/middleware/error-handler.ts`; add `"test": "vitest run"` and the `vitest` dev dependency to `packages/{queue,email-templates,logger}` and `apps/worker`
- Test: `apps/worker/test/outbox-email.test.ts`

**Interfaces:**

```ts
export function sealPayload(data: unknown, key: string, eventId: string): string; // "v1:" + AES-256-GCM, random 12-byte IV, key via HKDF-SHA256, eventId as AAD
export function openPayload<T>(sealed: string, key: string, eventId: string): T; // throws if tampered, wrong version or another event's payload
export type AuthEmailEvent =
  | {
      type: "customer.verify-email" | "customer.reset-password" | "staff.set-password";
      to: string;
      name: string;
      url: string;
    }
  | { type: "customer.signup-attempt" | "staff.mfa-reset"; to: string; name: string };
export function renderAuthEmail(event: AuthEmailEvent): EmailMessage; // @aura/email-templates
export interface EmailSender {
  send(to: string, message: EmailMessage, eventId: string): Promise<void>;
}
```

`AuthEmailEvent` lives in `@aura/contracts`. Outbox rows store `payloadJson: { sealed: string }` and `eventType` set to `type`. `attempts` counts tries that failed or were abandoned, not claims.

- [ ] **Step 1: Write failing unit tests:** seal then open round-trips; changing one character throws; opening one event's payload with another event id throws; the sealed string does not contain the URL; a name of `<script>` is escaped in the HTML.
- [ ] **Step 2: Write failing logger tests.** Today the API log prints `?token=` from request URLs in `pinoHttp` **and** in `apps/api/src/middleware/error-handler.ts` (`path: req.originalUrl` on lines 23 and 48). Assert that a request to `/api/v1/auth/verify-email?token=SECRET` logs the path without the query string in both `pinoHttp` and `error-handler.ts`, and that `url`, `to`, `code`, `backupCodes` and `totpURI` are redacted both at the top level and one level down. `req.url` itself stays, without its query.
- [ ] **Step 3: Write failing integration tests:** a PENDING row is sent once, ends `PUBLISHED` and its `payloadJson` is `{}`; two relays running together send one email; a sender that fails twice then works delivers once with `attempts` 2; five failures end `FAILED` with the payload cleared; a row abandoned in `PROCESSING` for over 5 minutes is sent, and its old job does nothing if it wakes up later; the BullMQ job data contains only `{ eventId, attempt }`.
- [ ] **Step 4: Implement.** The relay claims rows using tagged `$queryRaw` with `FOR UPDATE SKIP LOCKED`, sets `PROCESSING` and `lockedAt`, then enqueues job id `${eventId}-${attempts}` with `{ attempts: 1, removeOnComplete: true, removeOnFail: true }`, so a finished job never blocks a later retry. The outbox owns retries: next attempt after `10s * 2^attempts`, `FAILED` after 5. Reclaiming an abandoned row adds 1 to `attempts`. The processor sends only if the row is still `PROCESSING` with the same `attempts` as its job. `SmtpEmailSender` uses nodemailer; `ResendEmailSender` calls Resend's HTTP API with `fetch` and the event id as its idempotency key. `lastError` never contains the address or URL.
- [ ] **Step 5: State the delivery guarantee** in a comment on the processor and in `docs/ARCHITECTURE.md`: at least once. Resend removes duplicates by key. SMTP can send twice if the worker dies after sending and before saving `PUBLISHED`, which is acceptable for these emails.
- [ ] **Step 6: Run** `pnpm turbo run test --filter=@aura/queue --filter=@aura/email-templates --filter=@aura/logger --filter=@aura/worker`. Expect PASS.
- [ ] **Step 7: Commit** `feat(worker): send encrypted outbox emails`.

### Task 4: Customer sign-up, login, verification and reset

**Files:**

- Create: `apps/api/src/modules/auth/{password,auth-email,customer-auth,mount-auth}.ts`, `apps/api/src/middleware/{rate-limit,origin-check,require-customer}.ts`, `apps/api/src/modules/me/*`, `packages/contracts/src/auth/index.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/server.ts`, `packages/contracts/src/common/index.ts`, `packages/contracts/src/openapi.ts`
- Test: `apps/api/test/customer-auth.test.ts`

**Interfaces:**

```ts
export function createCustomerAuth(deps: AuthDeps): CustomerAuth; // AuthDeps = { env, prisma, redis, logger }
export function enqueueAuthEmail(
  deps: AuthDeps,
  event: AuthEmailEvent,
  aggregateId: string,
): Promise<void>;
export function mountAuth(
  auth: { handler(req: Request): Promise<Response> },
  options: { basePath: string; origin: string; allowedRoutes: ReadonlySet<string> }, // e.g. "POST /sign-in/email"
): RequestHandler;
export function hashIp(ip: string, secret: string): string; // HMAC-SHA256, key from HKDF with info "ip-hash"
export function createRateLimiter(redis: Redis): {
  consume(
    key: string,
    limit: number,
    windowSec: number,
  ): Promise<{ allowed: boolean; retryAfterSec: number }>;
};
export function requireOrigin(allowed: string): RequestHandler; // 403 CSRF_INVALID
export function requireCustomer(auth: CustomerAuth): RequestHandler; // sets res.locals.customer = { id, name, email, sessionId }
```

`createApp` options gain `customerAuth`. New error codes: `INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`, `INVALID_TOKEN`, `INVALID_MFA_CODE`, `MFA_CODE_REUSED`, `MFA_ENROLMENT_REQUIRED`, `MFA_STEP_UP_REQUIRED`. The unused `MFA_REQUIRED` is removed: a login that needs a code returns 200 with `twoFactorRedirect: true`.

Allowed customer routes: `POST /sign-up/email`, `POST /sign-in/email`, `POST /sign-out`, `GET /get-session`, `POST /send-verification-email`, `GET /verify-email`, `POST /request-password-reset`, `POST /reset-password`.

- [ ] **Step 1: Write failing tests** (`origin` is `STOREFRONT_URL` unless stated):
  - sign-up, open the emailed link, log in, `GET /api/v1/me` → 200 with the same email
  - login before verifying → 403 `EMAIL_NOT_VERIFIED`; wrong password and unknown email → identical 401 `INVALID_CREDENTIALS` bodies apart from `requestId`
  - sign-up with a new and an existing email → same status, same keys and same null or non-null fields; the owner gets `customer.signup-attempt`
  - reset request for a known and an unknown email → identical response
  - reset → old session gets 401; the link used twice → 400 `INVALID_TOKEN`
  - `" Asha@Example.com "` signs up, signs in and resets as `asha@example.com`, and shares its rate-limit count
  - `/change-password`, `/update-user`, `/list-sessions` and an invented route → 404
  - an `OPTIONS` preflight from the storefront → 204 with its CORS headers
  - 6th login in a minute → 429 `RATE_LIMITED` with `Retry-After`; still 429 when `X-Forwarded-For` changes each time with `TRUST_PROXY_HOPS=0`; with `TRUST_PROXY_HOPS=1` two different forwarded addresses are counted separately
  - `POST` with `Origin: https://evil.example`, and with no `Origin` → 403
  - sign-in and get-session JSON have no `token` at any depth; the cookie is `HttpOnly; SameSite=Lax` and starts `aec_cust`
  - customer A's session never returns customer B from `/me`, even with `?id=` of B
- [ ] **Step 2: Run** `pnpm turbo run test --filter=@aura/api`. Expect FAIL.
- [ ] **Step 3: Configure Better Auth:** `requireEmailVerification`, `revokeSessionsOnPasswordReset`, `resetPasswordTokenExpiresIn: 3600`, `onExistingUserSignUp`, `customSyntheticUser`, `verification.storeIdentifier: "hashed"`, `rateLimit.enabled: false`, `telemetry.enabled: false`, session 14 days with `updateAge` 1 day. Set `secret` explicitly and never rely on `BETTER_AUTH_SECRET`. Email hooks must construct storefront links (`/verify-email?token=<encoded>`, `/reset-password?token=<encoded>`) directly from the raw `token` (never emailing Better Auth's API URL and never double-encoding `token`). Emails run through `advanced.backgroundTasks` so known and unknown addresses take about the same time. `databaseHooks.session.create.before` replaces `ipAddress` with `hashIp(ip, CUSTOMER_AUTH_SECRET)`; staff use the newest `STAFF_AUTH_SECRET`. Register `GET /me` in `createOpenApiDocument()`.
- [ ] **Step 4: Wire it into `app.ts`.** Set `app.set("trust proxy", env.TRUST_PROXY_HOPS)` first. Remove `X-CSRF-Token` from `cors.allowedHeaders` (unused with strict origin checking). Then, after `cors(...)` and before `express.json()`, register `app.all("/api/v1/auth/*splat", mountAuth(...))`. Express 5 rejects a bare `*`.
- [ ] **Step 5: Implement `mountAuth`.** It builds the request URL from `req.originalUrl`, returns 404 for routes outside `allowedRoutes`, overwrites the header named in `advanced.ipAddress.ipAddressHeaders` (`x-aura-client-ip`) with `req.ip`, requires the exact origin on writes, removes every `token` field from JSON bodies, adds `no-store`, and converts errors to our envelope.
- [ ] **Step 6: Add the Better Auth `before` hook.** It sets `body.email` to `email.trim().toLowerCase()` first, because Better Auth does not trim and the hook runs before its own lowercasing, then applies the rate limits to that value. If Redis is down, auth requests get 503 `PROVIDER_UNAVAILABLE`.
- [ ] **Step 7: Run the tests.** Expect PASS.
- [ ] **Step 8: Commit** `feat(api): add customer authentication`.

### Task 5: Admin login, MFA, audit helper and first admin

Allowed staff routes: `POST /sign-in/email`, `POST /sign-out`, `GET /get-session`, `POST /request-password-reset`, `POST /reset-password`, and under `/two-factor`: `POST /enable`, `POST /verify-totp`, `POST /verify-backup-code`, `POST /generate-backup-codes`.

**Files:**

- Create: `apps/api/src/modules/auth/{staff-auth,totp-guard}.ts`, `apps/api/src/modules/audit/audit.service.ts`, `apps/api/src/modules/staff/staff-account.service.ts`, `apps/api/src/cli/{create-admin,reset-admin-mfa}.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/server.ts`, root `package.json` (`admin:create`, `admin:reset-mfa`)
- Test: `apps/api/test/staff-auth.test.ts`

**Interfaces:**

```ts
export function createStaffAuth(deps: AuthDeps): StaffAuth;
export function claimTotpCode(redis: Redis, staffId: string, code: string): Promise<boolean>; // SET NX EX 90 on an HMAC of the code
export function recordAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void>;
export function createStaffMember(
  deps,
  input: { email: string; name: string; actorStaffId: string | null },
): Promise<{ id: string }>;
export function resetStaffMfa(
  deps,
  input: { staffId: string; actorStaffId: string | null },
): Promise<void>;
// AuditEntry = { actorStaffId: string | null; action; entityType; entityId?; before?; after?; ipHash?; requestId? }
```

- [ ] **Step 1: Write failing tests:**
  - `/sign-up/email`, `/two-factor/disable`, `/two-factor/get-totp-uri` (returns the MFA secret for just a password), `/two-factor/send-otp`, `/two-factor/verify-otp`, `/change-password`, `/update-user`, `/change-email` and `/delete-user` on the staff URL → 404
  - `/two-factor/enable` with MFA already on → refused, and the old authenticator still works
  - `/two-factor/generate-backup-codes` without MFA in the last 15 minutes → 401 `MFA_STEP_UP_REQUIRED`
  - enrol, log out, log in → no session cookie until the code is accepted, then a session with `mfaVerifiedAt` set
  - the same code twice → 401 `MFA_CODE_REUSED`, including a code just used for enrolment
  - two simultaneous requests with one code → exactly one succeeds
  - a backup code works once
  - `trustDevice: true` → no `trust_device` cookie, and the next login still asks for a code
  - Redis unavailable → 503, no session
  - 6 wrong codes in a minute with an active session → 429 (Better Auth only locks the sign-in step)
  - a `DISABLED` staff member with the correct password → same 401 as a wrong password; one disabled between the password and the code → 401 and no session
  - a new admin has no `StaffAccount` row until the invite link is used, which creates it; the link works after 23 hours and fails after 25
  - after changing `STAFF_AUTH_SECRET` from `1:<old>` to `2:<new>,1:<old>`: old cookies → 401, and login with the same authenticator still works
  - customer cookie on staff routes and staff cookie on customer routes → 401
  - `recordAudit` drops any key matching `/password|secret|token|code/i` from the before and after data
  - the session expires 12 hours after login and is not extended by use
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** The `before` hook for `/two-factor/verify-totp` finds the staff id from the session (including during initial enrolment confirmation, not only login/step-up), or from the signed `two_factor` challenge cookie, then calls `claimTotpCode`. The `after` hook for TOTP and backup codes sets `mfaVerifiedAt` on the session returned to the browser; **if that update fails, fail closed** (return `500` and strip `Set-Cookie`, never returning an unverified session). MFA rate limits are keyed by staff id. The hook also sets `trustDevice: false` when present; deleting the field does not work, because Better Auth merges the original body back in. `databaseHooks.session.create.before` refuses any staff member who is not `ACTIVE`, which covers both the password step and the code step. Pass `secrets`, not `secret`. `requireEmailVerification` is off for staff, because the emailed invite link proves the address. Rewrite `staff.set-password` and staff `reset-password` email links to `${ADMIN_URL}/reset-password?token=<encoded>` from the raw token.
- [ ] **Step 4: Implement account creation and the commands.** `createStaffMember` inserts only the `StaffUser` and audit row in one transaction, then stores an invite token through `(await staffAuth.$context).internalAdapter.createVerificationValue` with identifier `reset-password:<token>` and a 24-hour expiry, and enqueues `staff.set-password`. The normal reset route accepts that token and creates the password row.
  - `pnpm admin:create --email <email> --name <name>` refuses when an active admin exists, and never prints or accepts a password.
  - `pnpm admin:reset-mfa --email <email>` deletes that admin's factor and sessions, audits it with a null actor and emails them. They keep their password and must enrol again.
- [ ] **Step 5: Run the tests.** Expect PASS. Check both commands' emails in Mailpit.
- [ ] **Step 6: Commit** `feat(api): add admin login with mandatory mfa`.

### Task 6: Admin route protection

**Files:** Create `apps/api/src/middleware/require-staff.ts`, `apps/api/src/modules/admin/admin-router.ts`; Test `apps/api/test/admin-access.test.ts`

**Interfaces:**

```ts
export function requireStaff(deps): RequestHandler; // res.locals.staff = { id, name, email, sessionId, mfaVerifiedAt }
export function requireRecentMfa(): RequestHandler; // 401 MFA_STEP_UP_REQUIRED after 15 minutes
export function createAdminRouter(deps): Router; // applies requireOrigin and requireStaff before any route
```

- [ ] **Step 1: Write failing tests:** no session → 401; staff without MFA → 403 `MFA_ENROLMENT_REQUIRED`; a customer session → 401; disabling an admin blocks their very next request; step-up at 14 min 59 s → passes, at 15 min 1 s → 401; wrong or missing origin on a `POST` → 403; an unknown `/admin/x` without a session → 401, not 404.
- [ ] **Step 2: Implement.** Every admin route is added to `createAdminRouter`, so none can miss the login, MFA, and `Cache-Control: no-store` checks. Add `GET /admin/me` returning name and email, and register it in `createOpenApiDocument()`. Apply `RL_ADMIN`: 180 per minute per session. Note in `docs/API_SPECIFICATION.md` that curl and other scripts must send an `Origin` header on writes.
- [ ] **Step 3: Run the tests.** Expect PASS.
- [ ] **Step 4: Commit** `feat(api): protect admin routes`.

### Task 7: Admin account management and audit log API

**Files:** Create `apps/api/src/modules/staff/*`, `apps/api/src/modules/audit/{audit.routes,audit.repository}.ts`, `packages/contracts/src/staff/index.ts`; Test `apps/api/test/staff-management.test.ts`

**Interfaces:** open to any admin; every write also needs `requireRecentMfa()`.

| Method and path                   | Body (`.strict()`)                      | Result                               |
| :-------------------------------- | :-------------------------------------- | :----------------------------------- |
| `GET /admin/staff`                | —                                       | Admins with status and MFA on or off |
| `POST /admin/staff`               | `{ email, name }`                       | 201, sends the set-password email    |
| `PATCH /admin/staff/:id`          | `{ name?, status? }`                    | 200                                  |
| `POST /admin/staff/:id/reset-mfa` | —                                       | 204, emails the staff member         |
| `GET /admin/audit-logs`           | `?cursor&limit<=100&actorId&entityType` | Cursor page, newest first            |

- [ ] **Step 1: Write failing tests:** disabling a staff member ends their sessions and deletes their pending MFA challenges and reset links immediately; resetting MFA deletes the factor and sessions and sends `staff.mfa-reset`; disabling the last active admin → 409 `CONFLICT`, also when the last two admins disable each other at the same moment; a duplicate email → 409; an unknown body field → 400; every write creates one audit row with actor, before, after and request id; if the audit insert fails, the change is rolled back; no audit row contains a password, token or secret.
- [ ] **Step 2: Implement** using `createStaffMember` and `resetStaffMfa` from Task 5. Change and audit share one transaction. The last-admin check first locks all active `staff_users` rows, ordered by id, with `FOR UPDATE`. Register all endpoints in `createOpenApiDocument()`.
- [ ] **Step 3: Run the tests.** Expect PASS.
- [ ] **Step 4: Commit** `feat(api): add admin management and audit log`.

### Task 8: Storefront screens

**Files:** Create `packages/ui/src/{text-field,form-message}.tsx`, `packages/api-client/src/auth-error.ts` (+ test), `apps/storefront/src/lib/auth-client.ts`, `apps/storefront/src/app/(auth)/{login,register,verify-email,forgot-password,reset-password}/page.tsx`, `apps/storefront/src/app/account/page.tsx`; Modify `apps/storefront/package.json` (`better-auth`), `packages/api-client/package.json` (`vitest`, test script)

**Interfaces:** `readAuthError(error: unknown): { code: ApiErrorCode; message: string }`; `TextField` props `label`, `error?`, `hint?` plus input props.

- [ ] **Step 1: Write failing tests for `readAuthError`:** it reads our envelope, and falls back to `INTERNAL_ERROR` for a network failure.
- [ ] **Step 2: Build the screens** with `createAuthClient` from `better-auth/react`, `baseURL` `${NEXT_PUBLIC_API_URL}/auth` (it already contains a path, so `basePath` is ignored) and `fetchOptions: { credentials: "include" }`, following `docs/UI_UX_GUIDELINES.md`. Login shows "Resend verification email" on `EMAIL_NOT_VERIFIED`. Register and forgot-password always show "Check your email". The verify page calls the API only on a button press, so email scanners do not trigger it. Both `/verify-email` and `/reset-password` keep the token in memory and remove it from the address bar on load. `/account` shows name, email and log out, and sends visitors without a session to `/login`. Return paths accept only same-site paths starting with a single `/`.
- [ ] **Step 3: Verify in a browser** at 390×844 and 1440×900: register → Mailpit link → login → account → log out → forgot → reset → login. Keyboard only works, errors are announced, no console errors.
- [ ] **Step 4: Run** `pnpm turbo run lint typecheck build --filter=@aura/storefront`. Expect PASS.
- [ ] **Step 5: Commit** `feat(storefront): add authentication screens`.

### Task 9: Admin screens

**Files:** Create `apps/admin/src/lib/auth-client.ts`, `apps/admin/src/components/{staff-guard,step-up-dialog}.tsx`, `apps/admin/src/app/(auth)/{login,mfa,mfa-setup,forgot-password,reset-password}/page.tsx`; Modify `apps/admin/src/app/page.tsx`, `apps/admin/package.json` (`better-auth`, `qrcode`, `@types/qrcode`)

**Interfaces:** `StaffGuard({ children })`; `useStepUp(): { run<T>(action: () => Promise<T>): Promise<T> }`, which opens the MFA dialog on `MFA_STEP_UP_REQUIRED` and retries once.

- [ ] **Step 1: Build the screens** with `twoFactorClient` and `baseURL` `${NEXT_PUBLIC_API_URL}/admin/auth`. `/reset-password` also serves invites and removes its token from the address bar on load. Setup asks for the password, shows a QR code (drawn on a `<canvas>` in the browser, never sent to a QR service) with a typed key as a fallback, checks one code, then shows the backup codes once with copy and download; "Continue" needs a "saved" tick. The MFA page has a "Use a backup code" option. `MFA_CODE_REUSED` shows "That code was already used. Wait for the next one."
- [ ] **Step 2: Replace the shell home page** with a signed-in page showing the person's name and email.
- [ ] **Step 3: Verify in a browser:** first login → forced setup → backup codes → log out → login with code → login with backup code → log out. Opening `/` without MFA always returns to setup.
- [ ] **Step 4: Run** `pnpm turbo run lint typecheck build --filter=@aura/admin`. Expect PASS.
- [ ] **Step 5: Commit** `feat(admin): add staff login and mfa screens`.

### Task 10: CI, docs and phase report

**Files:** Modify `.github/workflows/ci.yml`, `turbo.json`, and the docs in spec section 10: `AGENTS.md` rule 10, `docs/{SECURITY,ARCHITECTURE,DATABASE_DESIGN,API_SPECIFICATION,TECHNICAL_PRD,IMPLEMENTATION_ROADMAP,PROGRESS}.md`

- [ ] **Step 1: Map spec section 3 to tests.** Every row of that table has a named passing test; list them in the phase report.
- [ ] **Step 2: Make CI create and migrate both test databases**, and confirm the integration tests really run there rather than being skipped.
- [ ] **Step 3: Update the docs.** Remove the role and permission tables, the per-route permission column, `/admin/roles`, the CSRF token endpoints, hashed-session rule and password lockout; record the calls made in this plan, the `STAFF_AUTH_SECRET` rotation steps, the `admin:reset-mfa` recovery steps and the shared parent domain requirement.
- [ ] **Step 4: Run everything:** `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm audit --audit-level=high`. Expect exit 0.
- [ ] **Step 5: Run the stack** with `pnpm dev` and repeat both browser journeys from Tasks 8 and 9.
- [ ] **Step 6: Commit** `docs: record phase 2 authentication`, then write the phase completion report in the `AGENTS.md` format and wait for review.
