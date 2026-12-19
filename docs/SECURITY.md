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

1. **Password Hashing:** Argon2id (OWASP recommended parameters, e.g., `m=19456 KiB, t=2, p=1` tuned during Phase 1 load check for ~100–250ms latency).
2. **Opaque Hashed Sessions:**
   - 256-bit CSPRNG token returned only in cookie; PostgreSQL stores `SHA-256(token)`.
   - Customer cookie: `aec_cust_sid` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, 14-day sliding / 30-day max).
   - Admin cookie: `aec_admin_sid` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, 12-hour max, requires MFA verification for privileged roles).
   - Password change/reset immediately revokes all active sessions for that user.
3. **Admin MFA & Step-Up Authentication:**
   - TOTP MFA (`RFC 6238`) with encrypted secret at rest (`AES-256-GCM` using KMS/env master key) + single-use hashed recovery codes.
   - Required for `SUPER_ADMIN`, `FINANCE_MANAGER`, `STORE_MANAGER` (recommended for all staff).
   - High-risk actions (`refunds:approve`, `staff:manage`, `settings:manage`) enforce recent MFA verification (< 15 min) or step-up prompt.
4. **CSRF Protection:**
   - Double-submit signed token OR custom header (`X-CSRF-Token` verified against session-bound CSRF token) + strict `Origin`/`Referer` allowlist check on all cookie-authenticated `POST/PUT/PATCH/DELETE` requests.
   - Webhook endpoints exempt from CSRF (authenticated strictly via HMAC signature).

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
