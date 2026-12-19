# Aura Elite Clothing — Technical Product Requirements Document (TECHNICAL_PRD)

| Field                       | Value                                                                        |
| :-------------------------- | :--------------------------------------------------------------------------- |
| **Architecture Style**      | Modular Monolith REST API + Separate Worker + 2 Next.js Frontends (Monorepo) |
| **Runtime Target**          | Node.js 26 LTS ("Lithium", EOL Apr 2029)                                     |
| **Package Manager / Build** | pnpm workspaces (`>=10`, tested locally on `12.29.0`) + Turborepo            |
| **Status**                  | Phase 0 Draft — Pending Approval                                             |

---

## 1. Repository & Local Environment Inspection

Inspected `/Users/nehachaudhary/Desktop/aura-clothing` prior to Phase 0 authoring:

- Directory is **empty** (not yet initialized as a Git repository).
- Local runtime observed: `node v26.15.0`, `pnpm 12.29.0`.
- Docker binary access requires confirmation on the host machine (sandbox blocked direct socket access during inspection).

---

## 2. Verified Technology Stack & Version Policy

Exact versions will be pinned with caret ranges/lockfile during Phase 1 initialization and audited against official release notes. Current verified stable major lines (as of Dec 2026):

| Layer                   | Technology                                    | Verified Stable Line                                                      | Rationale & Notes                                                                                                                                                                   |
| :---------------------- | :-------------------------------------------- | :------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Runtime**             | Node.js                                       | **26 LTS** ("Lithium")                                                    | Active LTS through Apr 2029; matches local runtime (`v26.15.0`). Pin via `.nvmrc` and Docker base image.                                                                            |
| **Language**            | TypeScript                                    | **5.x** (`strict: true`)                                                  | Enforce `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` where ergonomic, zero unjustified `any`.                                                                           |
| **Storefront & Admin**  | Next.js (App Router)                          | **16.x** (Active LTS)                                                     | Turbopack builds, RSC default, `revalidateTag` on-demand cache invalidation, `next/image`.                                                                                          |
| **UI & Styling**        | React, Tailwind CSS, shadcn/ui, Lucide        | Tailwind **v4.3.x**                                                       | CSS-first `@theme` tokens (no legacy `tailwind.config.js`), Oxide engine, accessible Radix primitives via shadcn/ui.                                                                |
| **Animation**           | Framer Motion                                 | Latest stable                                                             | Restrained luxury transitions respecting `prefers-reduced-motion`.                                                                                                                  |
| **Client State & Data** | TanStack Query + Zustand                      | Latest stable                                                             | Server state via TanStack Query; ephemeral UI state (cart drawer, filter sheet, guest local UI prefs) via Zustand.                                                                  |
| **Forms & Validation**  | React Hook Form + Zod                         | Zod **4.6.x**                                                             | Shared Zod schemas in `packages/contracts` power frontend forms, API validation, and OpenAPI generation.                                                                            |
| **Backend API**         | Express.js                                    | **5.3.x**                                                                 | Active major line (Express 4 EOL Dec 2027). Native async error propagation removes `express-async-errors` boilerplate.                                                              |
| **ORM & Database**      | Prisma ORM + PostgreSQL                       | Prisma **7.x** + PG **17/18** (PG 19 ready)                               | Prisma 7 is current stable (Prisma 8 is RC—avoid RC in production). **PG 17/18** recommended for broad managed-cloud support until managed hosts adopt PG 19.0 (released Nov 2026). |
| **Cache & Queues**      | Redis + BullMQ                                | Redis **7.x/8.x** + BullMQ **6.9.x**                                      | Reliable delayed/retried jobs; Redis NEVER acts as source of truth for inventory, orders, or payments.                                                                              |
| **Auth Hashing**        | Argon2id (`@node-rs/argon2` or `argon2`)      | Latest stable                                                             | Memory-hard hashing; verify native prebuild compatibility with Node 26 Alpine/Debian images in Phase 1.                                                                             |
| **Observability**       | Pino + Sentry                                 | Latest stable                                                             | Structured JSON logs with correlation IDs and strict PII redaction.                                                                                                                 |
| **API Docs**            | OpenAPI 3.1 (generated from Zod)              | `@asteasolutions/zod-to-openapi` (or Zod v4 native JSON Schema converter) | **Architect recommendation:** verify Zod 4 compatibility in Phase 1; fallback to `zod-openapi` if needed.                                                                           |
| **Testing**             | Vitest, Supertest, Playwright, Testcontainers | Latest stable                                                             | Real Postgres + Redis for concurrency, webhook, and outbox integration tests.                                                                                                       |

### External Provider Adapters (Strict Interfaces)

- **Payments:** `PaymentProvider` → `RazorpayAdapter` | `MockPaymentAdapter` (local dev only, guarded against `NODE_ENV=production`)
- **Shipping:** `ShippingProvider` → `ShiprocketAdapter` | `ManualShippingAdapter` | `MockShippingAdapter`
- **Object Storage:** `StorageProvider` → `S3CompatibleAdapter` (AWS S3 / Cloudflare R2 / MinIO)
- **Notifications:** `EmailProvider` → `ResendAdapter` | `SmtpAdapter` (Mailpit local); future `SmsProvider` & `WhatsAppProvider`
- **Analytics:** `AnalyticsDispatcher` → GA4 + Meta Pixel/CAPI (with shared `event_id` deduplication)
- **Error Tracking:** Sentry SDK across Storefront, Admin, API, and Worker

---

## 3. Architectural Evaluation & Recommended Refinements

Addressing the prompt's invitation to propose better ideas, trade-offs, and refinements:

| Area                      | Original PRD Idea                              | Architect Recommendation / Trade-off                                                                                                                                                                                                                                                                                                                  |
| :------------------------ | :--------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth Session Strategy** | Sessions or short-lived JWT + rotating refresh | **Prefer opaque hashed session tokens in PostgreSQL** (`sessions` table, SHA-256 hash stored) with `HttpOnly; Secure; SameSite=Lax` cookies for Storefront and Admin (separate cookie names & lifetimes). Instant revocation, zero JWT secret-rotation complexity, clean CSRF defense. Use Bearer opaque token (or JWT later) for future mobile apps. |
| **Identifier Strategy**   | UUIDs or justified alternative                 | **Use UUIDv7** (time-ordered, globally unique). Prevents B-tree fragmentation/bloat caused by random UUIDv4 inserts while avoiding sequential integer enumeration in public URLs.                                                                                                                                                                     |
| **OpenAPI Generation**    | Maintain Swagger/OpenAPI separately            | **Derive OpenAPI spec directly from `packages/contracts` Zod schemas** so runtime validation and API documentation can never drift.                                                                                                                                                                                                                   |
| **Prisma Limitations**    | Schema + constraints in Prisma                 | Prisma DSL cannot express complex `CHECK` constraints, partial unique indexes, generated `tsvector` columns, or `pg_trgm` GIN indexes. Add **versioned raw SQL statements directly in Prisma migration files** for all financial/inventory invariants.                                                                                                |
| **Express 5 vs Fastify**  | Express.js                                     | Keep **Express 5.3** per PRD (huge middleware ecosystem, minimal learning curve, native async error handling). Re-evaluate Fastify only if JSON serialization/CPU throughput becomes a measurable bottleneck.                                                                                                                                         |
| **Next.js Caching**       | Strategic SSR & caching                        | Combine **tag-based on-demand revalidation** (`revalidateTag` signed internal webhook triggered by API after product/category/CMS publish) with short fallback TTLs. Never cache private cart/checkout/account/admin routes.                                                                                                                          |
| **Image Pipeline**        | BullMQ `media.processor` resizes all assets    | Use **direct presigned S3/R2 uploads** + server-side MIME/magic-bytes validation. Offload dynamic responsive resizing to Cloudflare/Next Image CDN where available; use BullMQ worker for integrity checks, metadata extraction (width/height/dominant color), orphan cleanup, and AVIF/WebP fallback derivatives.                                    |
| **Outbox Relay**          | Outbox → Relay → BullMQ                        | Run Outbox Relay loop inside `apps/worker` using PostgreSQL `SELECT ... FOR UPDATE SKIP LOCKED` batched polling (1s interval + exponential backoff on idle), guaranteeing horizontal worker safety and zero lost events on API crash.                                                                                                                 |
| **Tax Engine**            | Configurable GST rate                          | Build a **deterministic rule-based GST calculator** supporting HSN codes, seller vs buyer state (`CGST+SGST` vs `IGST`), tax-inclusive reverse calculation in integer paise, and **value-threshold tax slabs** (critical for Indian apparel).                                                                                                         |
| **Single vs Dual Redis**  | Separate Redis in prod                         | Local/early MVP: single Redis instance with `noeviction` policy and key prefixing (`cache:`, `bull:`, `rl:`). Production scale: split into Redis Cache (`allkeys-lru`) and Redis Queue (`noeviction` + AOF persistence) to prevent cache evictions from dropping BullMQ jobs.                                                                         |

---

## 4. Technical Risks & Mitigations

| Risk                                              | Severity    | Impact                                               | Mitigation                                                                                                                                        |
| :------------------------------------------------ | :---------- | :--------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Overselling last unit under flash sale**        | Critical    | Unfulfillable orders, chargebacks, brand damage      | PostgreSQL atomic conditional update + `CHECK (on_hand_sellable >= reserved)` + deterministic SKU lock ordering + concurrency tests               |
| **Payment captured after reservation expiry**     | Critical    | Customer charged without stock                       | Reconciliation worker checks expired orders vs Razorpay; attempts re-allocation if stock still free, else auto-initiates full refund + alert      |
| **Duplicate Razorpay/Shiprocket webhooks**        | High        | Double confirmation, double refund, double shipment  | Raw-body HMAC verification + unique `(provider, event_id)` insert in `webhook_events` inside transaction                                          |
| **Client-side price / coupon manipulation**       | High        | Financial loss                                       | Backend ignores all client totals; recalculates cart, promotions, GST, and shipping deterministically from DB                                     |
| **Floating-point rounding discrepancies**         | High        | Partial refund sum ≠ payment sum                     | Integer paise everywhere; largest-remainder discount/tax allocation across order items                                                            |
| **Prisma migration breaking prod**                | High        | Downtime or data loss                                | Expand-and-contract migrations only; CI blocks destructive SQL keywords without manual override; automated pre-migration backup                   |
| **BullMQ job evicted by Redis memory cap**        | High        | Lost emails, stale reservations, uncreated shipments | `maxmemory-policy noeviction` for queue Redis + durable PostgreSQL transactional outbox as recovery source                                        |
| **Admin account takeover**                        | Critical    | Unauthorized refunds, price changes, PII dump        | Mandatory TOTP MFA for privileged roles, separate cookie/session store, rate limits, IP/session audit trail, step-up auth for refunds/settings    |
| **Zod 4 / Prisma 7 / Node 26 ecosystem mismatch** | Medium      | Phase 1 setup friction                               | Smoke-test dependency matrix (`@node-rs/argon2`, `zod-to-openapi`, Prisma 7 driver adapters, `bullmq`) immediately in Phase 1 before feature work |
| **COD RTO financial bleed**                       | Medium-High | Reverse shipping fees & locked inventory             | Configurable COD caps, PIN serviceability/risk table, phone OTP verification option, duplicate order velocity checks                              |
| **Large CSV import blocking API event loop**      | Medium      | API latency spikes / timeouts                        | Upload CSV to S3/MinIO via presigned URL; process row-by-row asynchronously in BullMQ worker with error report CSV                                |

---

## 5. Edge Cases Checklist (Must Be Designed & Tested)

1. **Product updated mid-checkout:** Price or stock changes between `/cart` view and `/checkout/orders` submit → quote mismatch returns structured `409 PRICE_CHANGED` / `INSUFFICIENT_STOCK` with refreshed snapshot so UI prompts confirmation.
2. **Variant archived/unpublished while in cart:** Cart shows item unavailable and blocks checkout until removed.
3. **Guest-to-customer cart merge conflict:** Same SKU exists in both carts → sum quantities capped at available stock; surface notice if capped. Coupon re-evaluated against merged cart and customer-level usage limit.
4. **Coupon per-customer / global usage limit race:** Enforce redemption inside same DB transaction as order creation using atomic conditional counter increment (`WHERE used_count < usage_limit`).
5. **Partial cancellation / partial return / partial refund:** Prorated order-level discount and GST must sum strictly to original captured amount across repeated partial refunds (no ±1 paise drift).
6. **Out-of-order provider webhooks:** E.g., `payment.captured` arrives before frontend `/payments/verify`, or `DELIVERED` arrives before `OUT_FOR_DELIVERY` → state machine handles idempotent forward convergence and ignores stale regressions.
7. **Multiple payment attempts for one order:** Customer fails UPI #1, retries with Card #2 → single `Order`, multiple `PaymentAttempt` rows; only winning capture confirms order; late capture on attempt #1 triggers auto-refund/reconciliation alert.
8. **Exchange replacement sells out before QC completes:** Exchange reserves replacement SKU per policy (`AT_APPROVAL` vs `ON_RECEIPT`); if unavailable when approved, notify support to offer alternate size or refund.
9. **Customer requests DPDP erasure while order is inside GST retention window:** Anonymize profile/address PII where legally permissible while preserving immutable tax invoice records in restricted archive.
10. **Timezone boundary errors:** Store all timestamps in UTC (`timestamptz`); convert to `Asia/Kolkata` (`IST`) only for FY invoice numbering, promotion display, daily dashboard aggregations, and customer UI.

---

## 6. Independent Order State Machines

Four decoupled state machines prevent illegal status jumps and invalid combinations. Direct arbitrary status updates via admin PATCH are forbidden.

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT
    PENDING_PAYMENT --> CONFIRMED: Payment captured or COD accepted
    PENDING_PAYMENT --> CANCELLED: Reservation expired / user cancelled / unrecoverable failure
    CONFIRMED --> PROCESSING: Fulfillment started
    CONFIRMED --> CANCELLED: Pre-pack cancellation + release/refund
    PROCESSING --> COMPLETED: All active items delivered or resolved
    PROCESSING --> CANCELLED: Full cancellation prior to dispatch
    COMPLETED --> [*]
    CANCELLED --> [*]
```

### Payment State Machine

- `PENDING` → `AUTHORIZED` | `CAPTURED` | `FAILED`
- `AUTHORIZED` → `CAPTURED` | `FAILED`
- `CAPTURED` → `PARTIALLY_REFUNDED` | `REFUNDED`
- `PARTIALLY_REFUNDED` → `PARTIALLY_REFUNDED` | `REFUNDED`
- COD orders remain `PENDING` until courier remittance/collection confirmation sets `CAPTURED`.

### Fulfillment State Machine

- `UNFULFILLED` → `PROCESSING` | `CANCELLED`
- `PROCESSING` → `PACKED` | `CANCELLED`
- `PACKED` → `SHIPPED` | `CANCELLED` (only if pickup/AWB cancelled)
- `SHIPPED` → `OUT_FOR_DELIVERY` | `DELIVERED` | `RTO`
- `OUT_FOR_DELIVERY` → `DELIVERED` | `RTO`
- `DELIVERED` → terminal (post-delivery handled by Return/Exchange machines)
- `RTO` → terminal (triggers warehouse receipt & QC restock workflow)

### Return State Machine

- `REQUESTED` → `UNDER_REVIEW` | `APPROVED` | `REJECTED`
- `UNDER_REVIEW` → `APPROVED` | `REJECTED`
- `APPROVED` → `PICKUP_SCHEDULED`
- `PICKUP_SCHEDULED` → `IN_TRANSIT`
- `IN_TRANSIT` → `RECEIVED`
- `RECEIVED` → `QUALITY_CHECK`
- `QUALITY_CHECK` → `REFUND_PENDING` (passed or damaged override with adjustment) | `REJECTED` (return-to-customer policy)
- `REFUND_PENDING` → `COMPLETED` (refund settled / exchange replacement dispatched)

_(Exchange extends the same physical return verification gates while tracking `replacementOrderId` / `replacementShipmentId` and `priceDeltaPaise`.)_

---

## 7. Non-Functional Requirements & Targets

| Category                                            | Target (Initial Launch Scale: up to ~500 concurrent users, ~100 orders/hr peak)                       |
| :-------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| **Core Web Vitals (p75, mobile)**                   | `LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1`                                                              |
| **API Latency (p95, excluding external providers)** | Public cached catalog GET `< 150ms`; Dynamic cart/search `< 300ms`; Checkout order creation `< 600ms` |
| **Availability Target**                             | Storefront & API `99.9%` monthly target (single-region HA managed DB/Redis)                           |
| **RPO / RTO (Disaster Recovery)**                   | `RPO ≤ 15 min` (WAL/PITR backups), `RTO ≤ 2 hours` (documented restore drill)                         |
| **Accessibility**                                   | WCAG 2.2 AA across storefront checkout, navigation, filters, and admin workflows                      |
| **Security**                                        | Zero Critical/High CVEs at release; OWASP ASVS Level 2 baseline for auth/payments                     |
| **Data Consistency**                                | Zero oversells, zero duplicate orders per idempotency key, zero duplicate financial ledger entries    |

---

## 8. Estimated Infrastructure Requirements (Initial India Launch)

Prices are rough monthly planning ranges (USD/INR equivalent varies by provider region, typically Mumbai `ap-south-1` / `asia-south1`):

| Tier                  | Traffic Profile                    | Topology                                                                                                                                                                                              | Est. Monthly Infra Cost |
| :-------------------- | :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------- |
| **Staging**           | Team QA + CI                       | Single small VPS/PaaS + small managed PG/Redis (or single Docker host) + R2 free tier                                                                                                                 | $20 – $50 / mo          |
| **MVP Production**    | < 50k sessions/mo, < 500 orders/mo | CDN (Cloudflare) + 1–2 app containers (Storefront/Admin/API/Worker) + Managed PG (1–2 vCPU, 2–4 GB RAM, PITR) + Managed Redis (512 MB–1 GB, `noeviction`) + Cloudflare R2 + Resend + Sentry free/team | $80 – $180 / mo         |
| **Growth Production** | 250k+ sessions/mo, flash drops     | CDN + autoscaled API (2–4 replicas) + dedicated Worker + Managed PG HA (4 vCPU, 8–16 GB RAM, read replica for analytics) + Separate Cache & Queue Redis                                               | $350 – $900+ / mo       |

> **Cost-Saving Tip:** Cloudflare R2 offers zero egress fees, which significantly lowers product-photography bandwidth costs compared to AWS S3 egress for fashion storefronts.

---

## 9. External Integration Dependencies & Credentials Required

| Integration                                    | Purpose                                              | Required Before | Sandbox/Mock Available                                |
| :--------------------------------------------- | :--------------------------------------------------- | :-------------- | :---------------------------------------------------- |
| **Razorpay**                                   | UPI, Cards, Netbanking, Refunds, Webhooks            | Phase 6         | Yes — `MockPaymentAdapter` in dev                     |
| **Shiprocket**                                 | Serviceability, Rates, AWB, Tracking, Reverse Pickup | Phase 7         | Yes — `ManualShippingAdapter` / `MockShippingAdapter` |
| **Cloudflare R2 / S3**                         | Media storage & private return-photo bucket          | Phase 3         | Yes — MinIO in Docker Compose                         |
| **Resend / SMTP**                              | Transactional emails (order, reset, verification)    | Phase 2         | Yes — Mailpit in Docker Compose                       |
| **GA4 + Meta Pixel/CAPI**                      | Funnel & conversion attribution                      | Phase 9         | Disabled/console logger when IDs absent               |
| **Sentry**                                     | Error & performance monitoring                       | Phase 1 / 10    | No-op when `SENTRY_DSN` unset                         |
| **SMS / WhatsApp BSP** _(Optional Phase 9/11)_ | COD OTP & delivery alerts                            | Post-MVP        | Stubbed behind notification interface                 |
