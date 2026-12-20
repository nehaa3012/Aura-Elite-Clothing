# Phase 2 Design — Authentication with Better Auth

**Status:** Approved 20 Dec 2026. No auth code has been written yet.
**Decision record:** ADR-011 in [docs/adr/README.md](../adr/README.md).

## 1. In short

- [Better Auth](https://better-auth.com) handles passwords, sessions, email verification, password reset and MFA. We do not write that code ourselves.
- It runs inside `apps/api`. The storefront and admin only call the API.
- **Customers and staff are two separate Better Auth setups**, with separate tables, cookies and secrets. A customer account can never turn into a staff account.
- There are only two account types, customer and admin ("staff" in code). Every admin has full access (ADR-012).
- We still write: the rule that staff must use MFA, the audit log, and emails through our outbox.

## 2. Two separate setups

|                | Customer                                         | Staff                                                                                         |
| :------------- | :----------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| URL            | `/api/v1/auth/*`                                 | `/api/v1/admin/auth/*`                                                                        |
| Cookie prefix  | `aec_cust`                                       | `aec_admin`                                                                                   |
| Secret         | `CUSTOMER_AUTH_SECRET`                           | `STAFF_AUTH_SECRET`                                                                           |
| Tables         | `users`, `sessions`, `accounts`, `verifications` | `staff_users`, `staff_sessions`, `staff_accounts`, `staff_verifications`, `staff_two_factors` |
| Sign-up        | Public, email must be verified                   | Closed. Created by an existing admin; the first one by a command                              |
| MFA            | Not in Phase 2                                   | Authenticator app and backup codes                                                            |
| Session length | 14 days, extended while in use                   | 12 hours, not extended                                                                        |
| `SameSite`     | `Lax`                                            | `Strict`                                                                                      |
| Allowed origin | `STOREFRONT_URL`                                 | `ADMIN_URL`                                                                                   |

Both use Argon2id, UUIDv7 ids, Prisma, and host-only `HttpOnly` cookies (set on the API origin, no wildcard `Domain`) that are `Secure` outside local development.

**Why not one `users` table with a type column?** With one table, the public password reset would also work on staff accounts, and every query would have to remember to check the type. Separate tables remove that risk.

## 3. What testing showed

Better Auth 1.7.31 was run on Express 5 with Argon2id and in-memory storage. It has **not** been run with Prisma 7 and Postgres yet; that is the first build step.

| Behaviour                                     | Result                                          | What we do                              |
| :-------------------------------------------- | :---------------------------------------------- | :-------------------------------------- |
| Customer cookie used on the admin API         | Rejected                                        | Nothing extra                           |
| Request from another website using the cookie | Rejected (403)                                  | Nothing extra                           |
| Password reset                                | Ends old sessions; link works once              | Turn on `revokeSessionsOnPasswordReset` |
| Reset request for an unknown email            | Same reply as a known one                       | Nothing extra                           |
| Backup codes                                  | Work once; stored encrypted                     | Nothing extra                           |
| Wrong MFA codes                               | Locked after 10 tries                           | Nothing extra                           |
| Session token in the database                 | **Stored unhashed**                             | Accept, see 4.1                         |
| Staff without MFA                             | **Get a full session**                          | Our own check, see 4.2                  |
| Same authenticator code used twice            | **Accepted**                                    | Our own guard, see 4.3                  |
| Sign-up with an existing email                | Same status; one empty field differed in memory | Test on Postgres that replies match     |

## 4. Security gaps we close

**4.1 Session tokens.** Our current docs require hashed tokens in the database. Better Auth stores them unhashed but signs the cookie with a secret. In testing, a token copied from the database did not work without that signature. A database leak alone therefore does not expose sessions, unless the secret leaks too. We accept this and change the rule. The `bearer` plugin stays off; if mobile apps need it later, `requireSignature` must be on.

**4.2 Staff MFA.** Every `/api/v1/admin/*` route outside `/auth` requires a staff session with MFA turned on. Staff without it can only reach the MFA setup screen. This applies to **all** staff, which is simpler and safer than the current per-role rule. Turning MFA off is blocked; another admin can reset it, and that is audited. The "trust this device" option is removed.

**4.3 Code reuse.** Before an authenticator code is checked, we claim it in Redis for 90 seconds per staff user. A second use is refused. If Redis is down, staff login is refused.

**4.4 High-risk actions.** Refunds, staff changes and settings need an MFA check within the last 15 minutes, recorded on the staff session.

**4.5 CSRF.** Better Auth checks the request origin on its own routes only. We add the same strict origin check to all our cookie-based `POST`, `PUT`, `PATCH` and `DELETE` routes. The separate CSRF token endpoints in the API spec are then not needed.

**4.6 Rate limits.** Login, sign-up, reset and MFA: 5 per minute per IP and email, stored in Redis. `trust proxy` must match the real proxy setup, or the IP address can be faked.

**4.7 Updates.** Better Auth had several security fixes in 2026. We pin the exact version, and CI already fails on high-severity issues.

## 5. Account types

Two only: **customer** and **admin**. There are no roles or permissions. Better Auth's admin plugin is not used, because it adds user impersonation and its own role model.

- Every `/api/v1/admin/*` route requires an active admin account with MFA. Nothing else is checked, except the recent MFA check in 4.4.
- Any admin can approve refunds, change settings, and add or disable other admins. The audit log records who did what.
- Disabling an admin ends their sessions immediately. The last active admin cannot be disabled.

## 6. Emails

Better Auth asks us to send an email; we write an `outbox_events` row and the worker sends it (Mailpit locally, Resend in production).

- The links contain secret tokens, so the payload is encrypted and cleared once sent.
- Better Auth saves the token and we save the outbox row in separate steps. If the API crashes in between, the email is lost and the user presses "Resend".
- Someone signing up with an existing email gets the normal reply, and the account owner gets a notice.

## 7. Where the code goes

| Location                                | Contents                                                                    |
| :-------------------------------------- | :-------------------------------------------------------------------------- |
| `apps/api/src/modules/auth/`            | The two Better Auth setups, password hashing, email hooks, code-reuse guard |
| `apps/api/src/middleware/`              | `requireCustomer`, `requireStaff`, `requireRecentMfa`, origin check         |
| `apps/api/src/modules/staff/`, `audit/` | Admin account management, audit log                                         |
| `apps/worker/src/`                      | Outbox relay and email sender                                               |
| `apps/storefront`, `apps/admin`         | Login, sign-up, verify, reset and MFA screens, using Better Auth's client   |

Better Auth's routes must be registered **before** `express.json()`, and its errors converted to our standard error format.

## 8. Build order

1. Prove Better Auth with Prisma 7 and Postgres: both setups, the table names above, UUIDv7
2. Auth tables and migration
3. Customer sign-up, login, verify and reset, with emails through the outbox
4. Staff login, MFA, code-reuse guard, first admin command
5. Admin route protection, audit log, rate limits, origin check
6. Storefront and admin screens
7. Security tests on real Postgres and Redis, also in CI

**Done when** the Phase 2 exit criteria in the roadmap pass, plus tests for every row in section 3.

## 9. Decisions made

| #   | Question                            | Decision                                              |
| :-- | :---------------------------------- | :---------------------------------------------------- |
| 1   | Separate staff and customer tables? | Yes                                                   |
| 2   | MFA for all staff, or only some?    | All staff                                             |
| 3   | Google sign-in for customers now?   | Later. It needs Google credentials and is easy to add |
| 4   | Phone OTP login?                    | Later. It needs a paid SMS provider                   |
| 5   | Staff roles and permissions?        | None. Customer and admin only (ADR-012)               |

## 10. Docs to update at the end of Phase 2

Once implementation and tests pass (ADR-011 and ADR-012 govern in the meantime): `AGENTS.md` rule 10, `SECURITY.md` section 3, `ARCHITECTURE.md` section 3, `DATABASE_DESIGN.md` section 3.1 and every staff reference to `users`, `API_SPECIFICATION.md` section 4.1, `TECHNICAL_PRD.md`, the Phase 2 scope in the roadmap, and `PROGRESS.md`.
