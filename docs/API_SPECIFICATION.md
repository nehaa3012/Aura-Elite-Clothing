# Aura Elite Clothing — REST API Specification

**Base URL:** `/api/v1`  
**Contract Source of Truth:** Shared Zod schemas in `packages/contracts`, compiled to OpenAPI 3.1 (served at `/api/docs` in non-production environments and protected in production).

---

## 1. API Conventions

- **JSON Envelope (Errors):**
  ```json
  {
    "error": {
      "code": "INSUFFICIENT_STOCK",
      "message": "Only 1 unit left for AEC-OTS-BLK-M",
      "details": [{ "variantId": "...", "requested": 2, "available": 1 }],
      "requestId": "01950f3c-..."
    }
  }
  ```
- **Idempotency:** Retriable mutation endpoints accept `Idempotency-Key: <uuid>` (required on `POST /checkout/orders`, `POST /payments/initiate`, `POST /admin/orders/:id/refunds`, `POST /admin/orders/:id/fulfill`). Replaying a key with the same payload returns the stored response; replaying with a different payload returns `409 IDEMPOTENCY_KEY_CONFLICT`.
- **Pagination:** Offset pagination (`page`, `limit <= 50`) for storefront catalog browsing/SEO; cursor pagination (`cursor`, `limit <= 100`) for high-volume admin feeds (orders, audit logs, inventory movements).
- **Caching:** Public catalog GET endpoints return `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + `ETag`. All auth, cart, checkout, order, account, and admin endpoints strictly return `Cache-Control: no-store`.
- **Versioning:** URL prefix `/api/v1`. Non-breaking additive changes stay in `v1`; breaking contract changes require `v2`.

---

## 2. Rate Limit Tiers

| Tier             | Policy                             | Applies To                                                  |
| :--------------- | :--------------------------------- | :---------------------------------------------------------- |
| `RL_AUTH`        | 5 req / min per IP + email         | Login, register, forgot/reset password, MFA verify          |
| `RL_CHECKOUT`    | 10 req / min per IP / session      | `/checkout/quote`, `/checkout/orders`, `/payments/initiate` |
| `RL_PUBLIC_READ` | 120 req / min per IP               | Catalog, categories, collections, search, CMS               |
| `RL_MUTATION`    | 60 req / min per session           | Cart, wishlist, address, review, returns                    |
| `RL_WEBHOOK`     | Signature verified + burst 300/min | `/webhooks/razorpay`, `/webhooks/shipping`                  |
| `RL_ADMIN`       | 180 req / min per staff session    | `/admin/*`                                                  |

---

## 3. Standard Error Codes

`VALIDATION_ERROR (400)`, `UNAUTHENTICATED (401)`, `INVALID_CREDENTIALS (401)`, `EMAIL_NOT_VERIFIED (403)`, `INVALID_TOKEN (400)`, `INVALID_MFA_CODE (401)`, `MFA_CODE_REUSED (401)`, `MFA_ENROLMENT_REQUIRED (403)`, `MFA_STEP_UP_REQUIRED (401)`, `FORBIDDEN (403)`, `CSRF_INVALID (403)`, `NOT_FOUND (404)`, `CONFLICT (409)`, `PRICE_CHANGED (409)`, `INSUFFICIENT_STOCK (409)`, `INVALID_STATE_TRANSITION (409)`, `IDEMPOTENCY_KEY_CONFLICT (409)`, `COUPON_INVALID (422)`, `RETURN_WINDOW_EXPIRED (422)`, `PUBLISH_INCOMPLETE (422)`, `MEDIA_INVALID (422)`, `MEDIA_NOT_READY (422)`, `POSTER_REQUIRED (422)`, `RATE_LIMITED (429)`, `PROVIDER_UNAVAILABLE (502/503)`, `INTERNAL_ERROR (500)`.

---

## 4. Endpoint Catalog

> Auth levels: `Public` (no auth), `GuestOrCust` (guest cookie or customer session), `Customer` (authenticated customer), `Staff(perm)` (authenticated admin session + MFA for privileged actions + granular permission).

### 4.1 Authentication, Profile & Admin Access _(Implemented Phase 2 — ADR-011, ADR-012)_

> **Note for `curl` and scripts:** Every cookie-authenticated `POST`, `PUT`, `PATCH`, and `DELETE` route checks the exact `Origin` header (`STOREFRONT_URL` for customer, `ADMIN_URL` for admin). Scripts must send `-H "Origin: http://localhost:3001"` (or `3000`). Any unlisted Better Auth route returns `404`. Separate CSRF token endpoints and `/admin/roles` do not exist.

| Method  | Path                                           | Auth               | Summary                                                                    |
| :------ | :--------------------------------------------- | :----------------- | :------------------------------------------------------------------------- |
| `POST`  | `/auth/sign-up/email`                          | Public             | Register customer (enumeration-safe; queues verification email)            |
| `POST`  | `/auth/sign-in/email`                          | Public             | Customer login (Argon2id + signed `aec_cust` cookie)                       |
| `POST`  | `/auth/sign-out`                               | Customer           | Revoke active customer session & clear cookie                              |
| `GET`   | `/auth/get-session`                            | Public             | Current customer session (token stripped from JSON)                        |
| `POST`  | `/auth/send-verification-email`                | Public             | Resend verification link                                                   |
| `GET`   | `/auth/verify-email?token=...`                 | Public             | Consume verification token                                                 |
| `POST`  | `/auth/request-password-reset`                 | Public             | Enumeration-safe password reset email (1h token)                           |
| `POST`  | `/auth/reset-password`                         | Public             | Single-use reset; revokes all customer sessions                            |
| `GET`   | `/me`                                          | Customer           | Customer profile (`id`, `name`, `email`; addresses/edit in Phases 4–5)     |
| `POST`  | `/admin/auth/sign-in/email`                    | Public             | Admin login (`twoFactorRedirect: true` once MFA enrolled)                  |
| `POST`  | `/admin/auth/sign-out`                         | Staff              | Revoke active admin session                                                |
| `GET`   | `/admin/auth/get-session`                      | Public             | Current admin session (token stripped from JSON)                           |
| `POST`  | `/admin/auth/request-password-reset`           | Public             | Enumeration-safe admin reset email (1h token)                              |
| `POST`  | `/admin/auth/reset-password`                   | Public             | Consume 24h invite or 1h reset token; creates `staff_accounts` on invite   |
| `POST`  | `/admin/auth/two-factor/enable`                | Staff (unenrolled) | Start TOTP enrolment (blocked if already enabled)                          |
| `POST`  | `/admin/auth/two-factor/verify-totp`           | Staff / Challenge  | Verify TOTP (Redis replay guard, stamps `mfa_verified_at`)                 |
| `POST`  | `/admin/auth/two-factor/verify-backup-code`    | Staff / Challenge  | Verify single-use backup code (stamps `mfa_verified_at`)                   |
| `POST`  | `/admin/auth/two-factor/generate-backup-codes` | Staff (step-up)    | Regenerate backup codes (`mfaVerifiedAt` < 15m)                            |
| `GET`   | `/admin/me`                                    | Admin + MFA        | Authenticated admin profile (`id`, `name`, `email`)                        |
| `GET`   | `/admin/staff`                                 | Admin + MFA        | List all admin accounts with status & MFA enabled flag                     |
| `POST`  | `/admin/staff`                                 | Admin (step-up)    | Create admin account & queue 24h set-password invite email                 |
| `PATCH` | `/admin/staff/:id`                             | Admin (step-up)    | Update name/status (revokes sessions on disable; blocks last active admin) |
| `POST`  | `/admin/staff/:id/reset-mfa`                   | Admin (step-up)    | Reset admin MFA, revoke sessions & queue notification email                |
| `GET`   | `/admin/audit-logs`                            | Admin + MFA        | Cursor-paginated audit logs (`?cursor&limit<=100&actorId&entityType`)      |

### 4.2 Public Catalog, Search & CMS

| Method | Path                          | Auth     | Summary                                                                                                                                                                             |
| :----- | :---------------------------- | :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/products`                   | Public   | Filter (`category`, `collection`, `size`, `color`, `fit`, `fabric`, `minPrice`, `maxPrice`, `inStock`, `discount`), sort (`newest`, `price_asc`, `price_desc`, `popular`), paginate |
| `GET`  | `/products/:slug`             | Public   | Full PDP: variants, stock status (`IN_STOCK`/`LOW_STOCK`/`OUT_OF_STOCK`), size guide, care/fabric/Legal Metrology info, approved reviews summary                                    |
| `GET`  | `/products/:slug/related`     | Public   | Related products (same category/collection)                                                                                                                                         |
| `GET`  | `/categories`                 | Public   | Hierarchical category tree                                                                                                                                                          |
| `GET`  | `/categories/:slug`           | Public   | Category metadata + SEO                                                                                                                                                             |
| `GET`  | `/collections`                | Public   | Active collections                                                                                                                                                                  |
| `GET`  | `/collections/:slug`          | Public   | Collection metadata + hero + SEO                                                                                                                                                    |
| `GET`  | `/search`                     | Public   | Postgres FTS + trigram search (`q`, facets, pagination)                                                                                                                             |
| `GET`  | `/search/suggest`             | Public   | Fast typeahead suggestions (products + categories)                                                                                                                                  |
| `GET`  | `/products/:slug/reviews`     | Public   | Paginated approved reviews                                                                                                                                                          |
| `POST` | `/products/:id/reviews`       | Customer | Submit review (verified flag set if linked to delivered `OrderItem`)                                                                                                                |
| `POST` | `/variants/:id/back-in-stock` | Public   | Register waitlist notification email/phone                                                                                                                                          |
| `GET`  | `/content/homepage`           | Public   | Active typed `homepage_sections` + banners                                                                                                                                          |
| `GET`  | `/content/pages/:slug`        | Public   | Policy / FAQ / About page content                                                                                                                                                   |
| `POST` | `/newsletter/subscribe`       | Public   | Subscribe email (consent timestamp logged)                                                                                                                                          |
| `POST` | `/shipping/serviceability`    | Public   | Check PIN code delivery ETA & COD eligibility (cached/adapter)                                                                                                                      |

### 4.3 Cart, Wishlist & Checkout

| Method   | Path                  | Auth             | Idempotent  | Summary                                                                                      |
| :------- | :-------------------- | :--------------- | :---------- | :------------------------------------------------------------------------------------------- |
| `GET`    | `/cart`               | GuestOrCust      | Yes         | Authoritative cart with live prices, stock warnings, free shipping progress                  |
| `POST`   | `/cart/items`         | GuestOrCust      | No          | Add variant (`variantId`, `quantity`), validates purchasability                              |
| `PATCH`  | `/cart/items/:id`     | GuestOrCust      | Yes         | Update item quantity                                                                         |
| `DELETE` | `/cart/items/:id`     | GuestOrCust      | Yes         | Remove item                                                                                  |
| `POST`   | `/cart/coupon`        | GuestOrCust      | Yes         | Validate & apply coupon code                                                                 |
| `DELETE` | `/cart/coupon`        | GuestOrCust      | Yes         | Remove coupon                                                                                |
| `POST`   | `/cart/merge`         | Customer         | Yes         | Explicitly merge guest cart token into customer cart                                         |
| `GET`    | `/wishlist`           | Customer         | Yes         | List wishlist items                                                                          |
| `POST`   | `/wishlist/items`     | Customer         | Yes         | Add item (idempotent)                                                                        |
| `DELETE` | `/wishlist/items/:id` | Customer (Owner) | Yes         | Remove item                                                                                  |
| `POST`   | `/checkout/quote`     | GuestOrCust      | Yes         | Calculate authoritative totals, GST split, discounts, shipping, COD fee, returns `quoteHash` |
| `POST`   | `/checkout/orders`    | GuestOrCust      | **Key Req** | Transactional inventory reservation + order creation (`PENDING_PAYMENT` or COD `CONFIRMED`)  |

### 4.4 Orders, Payments, Returns & Exchanges (Customer)

| Method | Path                                  | Auth             | Idempotent  | Summary                                                             |
| :----- | :------------------------------------ | :--------------- | :---------- | :------------------------------------------------------------------ |
| `GET`  | `/orders`                             | Customer         | Yes         | Paginated own orders                                                |
| `GET`  | `/orders/:id`                         | Customer (Owner) | Yes         | Full order snapshot, timeline, shipments, invoice download link     |
| `POST` | `/orders/track`                       | Public           | Yes         | Guest order lookup requiring `orderNumber` + (`email` or `phone`)   |
| `POST` | `/orders/:id/cancel`                  | Customer (Owner) | Yes         | Cancel eligible pre-pack order + trigger release/refund             |
| `POST` | `/payments/initiate`                  | GuestOrCust      | **Key Req** | Create Razorpay order + `PaymentAttempt` (returns checkout payload) |
| `POST` | `/payments/verify`                    | GuestOrCust      | Yes         | Verify HMAC signature + fetch authoritative provider status         |
| `GET`  | `/returns` / `POST` `/returns`        | Customer (Owner) | Yes/No      | List / create return request (validates window & eligible qty)      |
| `GET`  | `/returns/:id`                        | Customer (Owner) | Yes         | Return status & pickup tracking                                     |
| `POST` | `/exchanges` / `GET` `/exchanges/:id` | Customer (Owner) | No/Yes      | Create / view size or color exchange request                        |
| `POST` | `/media/return-evidence/presign`      | Customer         | No          | Presigned upload URL for private return photo bucket                |

### 4.5 Webhooks (Raw Body Signature Verified)

| Method | Path                 | Auth          | Summary                                                                                            |
| :----- | :------------------- | :------------ | :------------------------------------------------------------------------------------------------- |
| `POST` | `/webhooks/razorpay` | HMAC raw body | Deduplicated in `webhook_events`; handles `payment.captured`, `payment.failed`, `refund.processed` |
| `POST` | `/webhooks/shipping` | Token/HMAC    | Deduplicated Shiprocket tracking & RTO updates                                                     |

### 4.6 Admin Endpoints (Representative Groups)

| Method           | Path                                                               | Permission                    | Summary                                                                                  |
| :--------------- | :----------------------------------------------------------------- | :---------------------------- | :--------------------------------------------------------------------------------------- |
| `GET`            | `/admin/dashboard`                                                 | `analytics:read`              | Today's orders, revenue, pending fulfillments/returns, low-stock & failed-payment alerts |
| `GET/POST/PATCH` | `/admin/products` (`/:id`)                                         | `products:read/create/update` | Full product & variant matrix CRUD                                                       |
| `POST`           | `/admin/products/:id/publish`                                      | `products:publish`            | Runs completeness gate, sets `ACTIVE`, emits cache invalidation                          |
| `POST`           | `/admin/products/:id/archive`                                      | `products:archive`            | Archives product safely                                                                  |
| `POST`           | `/admin/products/import-csv`                                       | `products:create`             | Presigned CSV import processed async in BullMQ                                           |
| `GET`            | `/admin/products/export-csv`                                       | `products:read`               | Stream/async export                                                                      |
| `POST`           | `/admin/media/presign`                                             | `products:update`             | Presigned product image upload URL (strict MIME/size bounds)                             |
| `GET/POST/PATCH` | `/admin/categories`, `/collections`, `/attributes`, `/size-guides` | `products:*`                  | Dynamic catalog metadata management                                                      |
| `GET`            | `/admin/inventory`                                                 | `inventory:read`              | SKU-level sellable/reserved/damaged view + alerts                                        |
| `POST`           | `/admin/inventory/adjustments`                                     | `inventory:adjust`            | Atomic stock adjustment + mandatory reason + movement ledger                             |
| `GET`            | `/admin/orders` / `/:id`                                           | `orders:read`                 | Cursor-paginated search/filter + full timeline & fraud flag                              |
| `POST`           | `/admin/orders/:id/fulfill`                                        | `orders:fulfill`              | Move to `PACKED` & enqueue shipment creation (or manual AWB)                             |
| `POST`           | `/admin/orders/:id/cancel`                                         | `orders:cancel`               | Controlled cancellation + stock release + optional refund                                |
| `POST`           | `/admin/orders/:id/refunds`                                        | `refunds:approve`             | Partial/full refund + Credit Note + Razorpay refund call (step-up MFA)                   |
| `POST`           | `/admin/orders/:id/cod-remit`                                      | `payments:read`               | Mark COD remittance collected                                                            |
| `GET/PATCH`      | `/admin/returns/:id`, `/admin/exchanges/:id`                       | `orders:fulfill`              | Approve, reject, schedule pickup, record QC & restock                                    |
| `GET/POST/PATCH` | `/admin/coupons`, `/promotions`                                    | `promotions:manage`           | Discount campaign lifecycle                                                              |
| `GET/PATCH`      | `/admin/reviews`                                                   | `products:update`             | Moderate reviews                                                                         |
| `GET/PUT`        | `/admin/content/homepage`, `/banners`, `/pages`                    | `settings:manage`             | Typed CMS management                                                                     |
| `GET`            | `/admin/analytics`                                                 | `analytics:read`              | Sales trends, AOV, category/collection revenue, RTO, turnover                            |
| `GET/POST/PATCH` | `/admin/staff`, `/roles`                                           | `staff:manage`                | Staff account & RBAC management                                                          |
| `GET`            | `/admin/audit-logs`                                                | `staff:manage`                | Filterable immutable audit trail                                                         |
| `GET/PUT`        | `/admin/settings`                                                  | `settings:manage`             | Store settings, GST slabs, shipping & COD config                                         |

### 4.7 Health & Readiness

| Method | Path            | Auth                 | Summary                                                         |
| :----- | :-------------- | :------------------- | :-------------------------------------------------------------- |
| `GET`  | `/health/live`  | Public               | Lightweight process liveness (`200 OK`)                         |
| `GET`  | `/health/ready` | Public (internal LB) | Checks PostgreSQL `SELECT 1` + Redis `PING` (`503` if degraded) |
