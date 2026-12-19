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

`VALIDATION_ERROR (400)`, `UNAUTHENTICATED (401)`, `MFA_REQUIRED (401)`, `FORBIDDEN (403)`, `CSRF_INVALID (403)`, `NOT_FOUND (404)`, `CONFLICT (409)`, `PRICE_CHANGED (409)`, `INSUFFICIENT_STOCK (409)`, `INVALID_STATE_TRANSITION (409)`, `IDEMPOTENCY_KEY_CONFLICT (409)`, `COUPON_INVALID (422)`, `RETURN_WINDOW_EXPIRED (422)`, `RATE_LIMITED (429)`, `PROVIDER_UNAVAILABLE (502/503)`, `INTERNAL_ERROR (500)`.

---

## 4. Endpoint Catalog

> Auth levels: `Public` (no auth), `GuestOrCust` (guest cookie or customer session), `Customer` (authenticated customer), `Staff(perm)` (authenticated admin session + MFA for privileged actions + granular permission).

### 4.1 Authentication & Profile

| Method         | Path                             | Auth               | Idempotent | Summary                                                                                                                                                 |
| :------------- | :------------------------------- | :----------------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST`         | `/auth/register`                 | Public             | No         | Register customer account (enumeration-safe response on duplicate)                                                                                      |
| `POST`         | `/auth/login`                    | Public             | No         | Customer login (Argon2id + sets `aec_cust_sid` cookie + merges guest cart)                                                                              |
| `POST`         | `/auth/logout`                   | Customer           | Yes        | Revoke active customer session & clear cookie                                                                                                           |
| `POST`         | `/auth/refresh`                  | Customer           | Yes        | Rotate active session token & extend sliding expiry                                                                                                     |
| `POST`         | `/auth/forgot-password`          | Public             | Yes        | Always returns `202` (prevents account enumeration); enqueues email                                                                                     |
| `POST`         | `/auth/reset-password`           | Public             | No         | Validate single-use token, update hash, revoke all sessions                                                                                             |
| `POST`         | `/auth/verify-email`             | Public             | Yes        | Consume verification token                                                                                                                              |
| `GET`          | `/auth/csrf`                     | Public             | Yes        | Issue the `X-CSRF-Token` value: bound to the customer session, or to a signed pre-login cookie. Reissued after login                                    |
| `POST`         | `/admin/auth/login`              | Public             | No         | Staff login (returns `MFA_REQUIRED` challenge if MFA enabled; privileged staff without MFA get `details.enrolmentRequired` and can only call MFA setup) |
| `GET`          | `/admin/auth/csrf`               | Public             | Yes        | Same as `/auth/csrf`, for the admin session                                                                                                             |
| `POST`         | `/admin/auth/mfa/verify`         | Challenge          | No         | Verify TOTP code or single-use recovery code and issue `aec_admin_sid` cookie                                                                           |
| `POST`         | `/admin/auth/mfa/setup`          | Staff or Challenge | No         | Start MFA enrolment; returns the TOTP secret and `otpauth://` URI. Replacing an existing factor needs step-up MFA                                       |
| `POST`         | `/admin/auth/mfa/setup/confirm`  | Staff or Challenge | No         | Confirm the first TOTP code, enable MFA, return recovery codes once                                                                                     |
| `POST`         | `/admin/auth/mfa/recovery-codes` | Staff (step-up)    | No         | Replace all recovery codes; returns the new set once                                                                                                    |
| `POST`         | `/admin/auth/logout`             | Staff              | Yes        | Revoke staff session                                                                                                                                    |
| `GET`          | `/me`                            | Customer           | Yes        | Profile + address summary                                                                                                                               |
| `PATCH`        | `/me`                            | Customer           | Yes        | Update profile details & marketing opt-in                                                                                                               |
| `GET/POST`     | `/me/addresses`                  | Customer           | Yes/No     | List / create saved addresses                                                                                                                           |
| `PATCH/DELETE` | `/me/addresses/:id`              | Customer (Owner)   | Yes        | Update / delete saved address                                                                                                                           |
| `POST`         | `/me/privacy/consent`            | GuestOrCust        | No         | Record DPDP consent choice                                                                                                                              |
| `POST`         | `/me/privacy/erasure-request`    | Customer           | Yes        | Request DPDP data export/deletion                                                                                                                       |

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
