# Aura Elite Clothing — Security Architecture & Threat Model

## 1. Security Baseline & Principles

Target baseline: **OWASP ASVS Level 2** for authentication, session management, access control, payments, and API integrity.

- Defense in depth: enforce every authorization, price, state-transition, and upload check **server-side**.
- Zero trust of client inputs (totals, discounts, payment status callbacks, uploaded MIME types, headers).
- Fail closed on missing secrets, invalid webhook signatures, or unavailable authorization checks.

---

## 2. STRIDE Threat Model (High-Risk Surfaces)

| Threat Category            | Attack Scenario                                                                            | Mitigation Control                                                                                                                                                                          |
| :------------------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Spoofing**               | Credential stuffing / brute-force on customer or admin login                               | Argon2id hashing, IP+email rate limits, progressive account lockout, uniform generic errors (no enumeration), mandatory TOTP MFA on privileged admin roles                                  |
| **Tampering**              | Manipulating cart price, quantity, discount, GST, or `payment_status` in checkout request  | Authoritative backend pricing engine, `quoteHash` verification, Zod strict object schemas (`.strict()` rejects unknown fields), raw-body HMAC webhook verification                          |
| **Repudiation**            | Disputed manual refund, price change, or inventory adjustment                              | Immutable `audit_logs`, `order_status_history`, `inventory_movements`, `payment_events` recording actor ID, role, request ID, before/after JSON                                             |
| **Information Disclosure** | IDOR accessing another customer's order/address/return; PII leaked in logs or public cache | Strict resource ownership checks (`where: { id, customerId }`), `Cache-Control: no-store` on all private endpoints, Pino secret/PII redaction paths, private bucket for return photos       |
| **Denial of Service**      | Checkout bots reserving all limited-drop inventory; oversized payload / regex DoS          | Rate limits per IP/session, max active reservations per email/IP heuristic, request body limits (`100kb` JSON default; raw buffer scoped to webhook routes only), 15-min auto-expiry worker |
| **Elevation of Privilege** | Customer hitting `/admin/*` or Support staff approving refunds                             | Completely separate cookie names & session scopes (`CUSTOMER` vs `ADMIN`), granular permission middleware on every route, deny-by-default RBAC                                              |

---

## 3. Authentication, Sessions & CSRF

Governed by ADR-011 and ADR-012 (Better Auth `1.7.31`, two separate instances inside `apps/api`).

1. **Password Hashing:** Argon2id (`m=19456 KiB, t=2, p=1`), length `10–128` characters. No password lockout (prevents denial-of-service account lockouts); MFA enforces Better Auth's 10-failure lockout.
2. **Separate Customer & Staff Sessions (Signed Cookies):**
   - Session tokens are stored unhashed in PostgreSQL (`sessions`, `staff_sessions`) and sent only inside HMAC-signed, host-only `HttpOnly` cookies (`Secure` outside local dev; no wildcard `Domain=.auraelite.in`). The `bearer` plugin remains disabled.
   - Customer: `/api/v1/auth/*`, prefix `aec_cust`, `CUSTOMER_AUTH_SECRET`, `SameSite=Lax`, 14-day sliding (`updateAge: 1d`).
   - Staff: `/api/v1/admin/auth/*`, prefix `aec_admin`, versioned `STAFF_AUTH_SECRET` (`2:<new>,1:<old>`), `SameSite=Strict`, 12-hour fixed (not extended by use).
   - **Rotation note:** Adding a new version to `STAFF_AUTH_SECRET` logs all admins out while keeping enrolled MFA secrets decryptable. Never remove an old version until every admin enrolled under it has re-enrolled.
   - **Parent domain requirement:** Production storefront, admin, and API must share one parent domain (e.g., `admin.auraelite.in` and `api.auraelite.in`) so `SameSite=Strict` cookies are sent on `credentials: "include"` requests.
   - Password reset revokes all active sessions for that account.
   - Only explicitly allowlisted Better Auth routes are reachable; all other routes return `404`.
3. **Admin MFA & Step-Up Authentication (All Staff):**
   - Two account types only (`customer` and `admin`); no staff role/permission tables (ADR-012).
   - Every `/api/v1/admin/*` route outside `/admin/auth/*` requires an `ACTIVE` staff session with `twoFactorEnabled = true` and `mfaVerifiedAt` stamped. Staff without MFA receive `403 MFA_ENROLMENT_REQUIRED`.
   - TOTP replay guard claims each code atomically in Redis (`SET NX EX 90`) on enrolment, login, and step-up. Disabling MFA is blocked; `"trust this device"` is disabled; another admin or `pnpm admin:reset-mfa --email <email>` can reset MFA (audited + emailed).
   - High-risk writes (staff changes, MFA reset, future refunds/settings) require `mfaVerifiedAt` within the last **15 minutes** (`401 MFA_STEP_UP_REQUIRED`).
4. **CSRF Protection & Rate Limiting:**
   - Strict exact `Origin` check (`STOREFRONT_URL` for customer, `ADMIN_URL` for admin) on all cookie-authenticated `POST`, `PUT`, `PATCH`, and `DELETE` routes (`403 CSRF_INVALID`). Separate CSRF token endpoints are not used.
   - Redis rate limits: `5 req/min` per IP + email on auth writes, `30 req/min` per IP overall, `5 req/min` per staff ID on MFA verify, `180 req/min` per staff session on `/admin/*`. If Redis is unavailable, auth and admin checks **fail closed** (`503 PROVIDER_UNAVAILABLE`).
   - `TRUST_PROXY_HOPS` must match the real reverse-proxy topology so spoofed `X-Forwarded-For` headers cannot bypass rate limits.
   - Webhook endpoints are exempt from origin/CSRF checks (authenticated via raw-body HMAC signature).

---

## 4. Network, Headers & Content Security Policy

- **CORS:** Exact origin allowlist (`STOREFRONT_URL`, `ADMIN_URL`); never `*` with `credentials: true`.
- **Security Headers (Next.js & Express via Helmet):**
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `X-Frame-Options: DENY` (storefront/admin clickjacking defense)
  - Strict `Content-Security-Policy` allowing only self, CDN media origin, Razorpay Checkout SDK domains, and configured analytics endpoints (when consented).
- **Secrets Management:**
  - Startup Zod env validator fails fast if required secrets are absent or weak.
  - Zero server secrets prefixed with `NEXT_PUBLIC_`.
  - Production secrets injected via platform secret manager (rotated periodically and on staff offboarding).

---

## 5. Secure File Uploads & Media Handling

- Product images and return evidence photos use **short-lived presigned PUT URLs** (max 5 min TTL, explicit `Content-Length` cap & MIME allowlist: `image/jpeg`, `image/png`, `image/webp`, `video/mp4` for product video only).
- **No executable SVGs or HTML uploads** (prevents stored XSS).
- Worker validates **magic bytes** of uploaded file before transitioning `validation_status` from `PENDING` to `READY` and strips EXIF GPS metadata.
- Return evidence images reside in a **private bucket** accessed only via short-lived presigned GET URLs for authorized staff and the owning customer.

---

## 6. Payment & Webhook Security

- Raw request body parser (`express.raw`) registered **strictly** on `/api/v1/webhooks/razorpay` _before_ `express.json()` so HMAC-SHA256 verification uses exact bytes.
- Timing-safe comparison (`crypto.timingSafeEqual`) for all signature/token checks.
- Card numbers, CVV, UPI PINs, and bank passwords never touch Aura Elite servers.
- `MockPaymentAdapter` throws a startup error if enabled while `NODE_ENV === 'production'`.

---

## 7. Data Privacy, Logging & DPDP Act (India) Controls

- **Pino Redaction:** Automatically redact `password`, `passwordHash`, `authorization`, `cookie`, `set-cookie`, `x-csrf-token`, `email`, `phone`, `address`, `razorpaySignature`, `mfaSecret`, and `token` from structured logs.
- **Consent Tracking:** Store granular opt-in/opt-out timestamps in `consent_records` with policy version.
- **Retention & Erasure Workflow:** Customer deletion requests anonymize `customer_profiles`, delete saved addresses & sessions, and detach personal email/phone from marketing lists while retaining immutable GST invoice/payment ledger records inside restricted statutory archives for 8 years (as mandated under Indian tax law).
- **Grievance Officer:** Publish contact details in footer/privacy policy page per Consumer Protection (E-Commerce) Rules & DPDP Act.

---

## 8. Supply Chain & CI Security Controls

- Frozen lockfile (`pnpm install --frozen-lockfile`).
- Automated `pnpm audit` / Dependabot / Renovate checks in CI.
- Secret scanning (Gitleaks / GitHub push protection).
- Static analysis & strict ESLint security rules (`no-eval`, `no-danger`, import boundary checks).
- Parameterized queries via Prisma everywhere; any `$queryRaw` must use tagged template parameters (`Prisma.sql`), **never** string interpolation (`$queryRawUnsafe` banned by ESLint).
