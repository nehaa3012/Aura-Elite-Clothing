# Aura Elite Clothing — Implementation Roadmap

Every phase is independently testable, reviewed before advancing, and produces a working vertical increment. Estimated durations assume a focused senior engineering team (adjust based on team size/parallelism).

---

## Phase Sequence Overview

```mermaid
flowchart LR
    P0["P0: Docs & Arch"] --> P1["P1: Foundation"]
    P1 --> P2["P2: Auth & RBAC"]
    P2 --> P3["P3: Catalog & Inv"]
    P3 --> P4["P4: Storefront"]
    P3 --> P5["P5: Cart & Checkout"]
    P4 --> P5
    P5 --> P6["P6: Payments & Orders"]
    P6 --> P7["P7: Shipping"]
    P7 --> P8["P8: Returns/Exch"]
    P8 --> P9["P9: Analytics & CMS"]
    P9 --> P10["P10: Prod Readiness"]
```

> **Parallel Experience Engineering Track (E0–E7):** Alongside this commerce roadmap, visual craft, motion, 3D garments, media optimization, and Core Web Vitals are tracked in [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md) (`CREATIVE_DIRECTION.md`, `DESIGN_SYSTEM.md`, `MOTION_SYSTEM.md`, `THREE_D_ARCHITECTURE.md`, `MEDIA_PIPELINE.md`, `PERFORMANCE_BUDGET.md`). Commerce phases and invariants below remain fully preserved.

---

## Phase Breakdown & Measurable Acceptance Criteria

### Phase 0 — Architecture & Documentation

- **Deliverables:** `PRD.md`, `TECHNICAL_PRD.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `API_SPECIFICATION.md`, `SECURITY.md`, `UI_UX_GUIDELINES.md`, `IMPLEMENTATION_ROADMAP.md`, `TESTING_STRATEGY.md`, `AGENTS.md`, `docs/adr/README.md`.
- **Exit Criteria:** All 12 Mermaid diagrams valid; missing Indian e-commerce requirements & unresolved business decisions documented; stakeholder sign-off on open ADRs before Phase 1 begins.

### Phase 1 — Project Foundation & Tooling _(Complete)_

- **Scope:** Initialize Git, Turborepo, pnpm workspaces, `apps/storefront`, `apps/admin`, `apps/api`, `apps/worker`, shared packages (`db`, `domain`, `contracts`, `api-client`, `ui`, `config`, `logger`, `queue`, `email-templates`, `utils`, `eslint-config`, `typescript-config`), Docker Compose (`postgres`, `redis`, `minio`, `mailpit`), `.env.example`, Prisma 7 base setup + health migration, Zod env validation, Pino logger, `/health/live` & `/health/ready`, Husky + lint-staged, GitHub Actions CI.
- **Verify Dependency Matrix:** Smoke-test Node 26 + Next 16 + Tailwind 4 + Express 5 + Prisma 7 + BullMQ 6 + Zod 4 + Argon2id + OpenAPI generator together.
- **Exit Criteria:** `pnpm infra:up && pnpm dev` boots all apps cleanly; `pnpm lint && pnpm typecheck && pnpm build && pnpm test` pass; `/health/ready` returns `200` (and `503` when DB/Redis stopped); ESLint blocks frontend imports of `packages/db`.

### Phase 2 — Authentication, Sessions & Admin Access _(Complete — ADR-011, ADR-012)_

- **Scope:** Two isolated Better Auth `1.7.31` instances inside `apps/api` (`users`/`sessions`/`accounts`/`verifications` vs `staff_users`/`staff_sessions`/`staff_accounts`/`staff_verifications`/`staff_two_factors`), append-only `audit_logs` trigger, versioned `STAFF_AUTH_SECRET`, encrypted `outbox_events` email relay (`apps/worker`), Redis rate limits & TOTP replay guard, strict `Origin` checks, mandatory MFA + 15m step-up for all admins, `admin:create` / `admin:reset-mfa` CLI scripts, storefront auth & account screens, and admin login/MFA setup/step-up screens.
- **Exit Criteria:** Customers cannot access `/admin/*` or other customers' resources; MFA enforced on every admin route; password reset revokes all active sessions; account enumeration prevented on sign-up/forgot-password; TOTP replay and concurrent last-admin disable blocked; Vitest + Supertest integration suite passes against real Postgres + Redis.

### Phase 3 — Catalog, Variants, Media & Inventory _(~1.5–2 weeks; synced with Experience E3)_

- **Scope:** Prisma schema & custom SQL constraints for Catalog + Inventory + Size Guides; Dynamic Attributes/Values; Product → Variant matrix generator with unique normalized `combination_hash` & SKU; Publish completeness gate (standard 2D image + SKU + price + category + compliance; 3D optional); **Extended Media Pipeline (`ADR-015`, `ADR-017`):** `media_assets` + color-scoped `product_media` supporting optional `.glb` 3D models, 360° image sequences/manifests, mandatory static `poster_asset_id`, checksum versioning, immutable CDN delivery headers & CORS; Presigned S3/MinIO uploads + Worker magic-bytes validation (images, MP4/WebM, glTF v2 binary chunk validation); Inventory levels, append-only `inventory_movements`, manual adjustments with reason & audit; Admin CRUD screens for Products, Categories, Collections, Size Guides, Inventory, plus optional 3D/360° media uploader & status badges; CSV async import/export.
- **Exit Criteria:** Negative stock rejected at DB constraint level; duplicate SKU/variant combination rejected; admin can create, upload/reorder images, preview, and publish a multi-color/size product **with or without 3D assets**; corrupt/oversized/scripted GLB rejected by worker; `GLB_MODEL` requires a `READY` static poster; realistic fashion seed dataset loaded (including optional sample 3D/360° media).

### Phase 4 — Customer Storefront Experience _(~1.5–2 weeks; synced with Experience E2, E4, E5)_

- **Scope:** `packages/ui` design system extension (`DESIGN_SYSTEM.md`, `Cormorant Garamond` + `Manrope`, Obsidian/Ivory/Stone/Muted Gold, fluid type, accessible primitives); Typed CMS homepage (`homepage_sections`, `banners`, `content_pages`, read API, seeded content — extended with `CINEMATIC_HERO`, `INTERACTIVE_RACK`, `LOOKBOOK_REEL`, `FABRIC_STORY`, `SHOP_THE_LOOK`; admin editor follows in Phase 9); Motion system (`MOTION_SYSTEM.md`: CSS + Motion + GSAP/ScrollTrigger + desktop-only Lenis, `prefers-reduced-motion`); Progressive SSR-first 3D islands (`THREE_D_ARCHITECTURE.md`: **Interactive Clothing Rack** on hangers + **360° Garment Viewer** with GLB → image sequence → static gallery fallback + real-time colour switching behind `CapabilityGate` & `WebGLBoundary`); PLP with URL-synced filters/sort/pagination/swatches/quick-add; PDP with animated gallery zoom, variant selector, size guide modal, care/fabric/Legal Metrology info, PIN stub check, reviews display; Search (`pg_trgm` + FTS) & suggest; Wishlist; Account shell; SEO (`sitemap.ts`, `robots.ts`, JSON-LD Product/Offer/Breadcrumb/Organization); Tag-based cache revalidation webhook.
- **Exit Criteria:** Zero hardcoded categories; mobile & desktop Lighthouse/CWV targets per [PERFORMANCE_BUDGET.md](PERFORMANCE_BUDGET.md) (`LCP ≤ 2.5s`, `CLS ≤ 0.1`, zero WebGL memory leaks); keyboard navigation & WCAG 2.2 AA contrast pass; `prefers-reduced-motion` respected; 100% of products browsable & purchasable with WebGL disabled; draft products invisible on public storefront.

### Phase 5 — Cart, Pricing Engine, Coupons & Checkout _(~1.5–2 weeks)_

- **Scope:** Pure `packages/domain` pricing engine (integer paise, largest-remainder discount allocation, configurable GST slabs for CGST/SGST vs IGST, shipping/COD rules); Guest & authenticated carts + login merge; Coupon engine with atomic redemption limits; Customer addresses + PIN validation; `POST /checkout/quote` (`quoteHash`) & `POST /checkout/orders` with `Idempotency-Key`, ordered SKU locking, `inventory_reservations`, and outbox events; Expiry worker releasing abandoned reservations; storefront cart drawer/page and checkout screens up to order creation (the payment step follows in Phase 6).
- **Exit Criteria:** Concurrency test (10 parallel checkouts for 1 unit in stock) yields exactly **1 order** and **9 `409 INSUFFICIENT_STOCK`**; client price tampering fails; retried idempotency key returns identical order without duplicates; expired reservations auto-release.

### Phase 6 — Payments, Webhooks, Invoices & Orders _(~1.5–2 weeks)_

- **Scope:** `PaymentProvider` interface + `RazorpayAdapter` + guarded `MockPaymentAdapter`; Online payment initiate/verify/retry (`PaymentAttempt`); Raw-body HMAC webhook endpoint with `webhook_events` deduplication; Late-payment-after-expiry reconciliation worker; COD checkout & risk checks + remittance flag; Order state machines (`ORDER`, `PAYMENT`, `FULFILLMENT`); Sequential FY GST Invoice PDF generator + immutable Credit Notes (needed for partial cancellation after invoicing); storefront payment, retry and order confirmation screens; Order notifications via outbox; Admin Order Management & timeline UI.
- **Exit Criteria:** Duplicate webhooks produce zero duplicate state/ledger entries; failed payment retry succeeds cleanly on same order; frontend fake success callback rejected without server/provider confirmation; partial cancellation prorates discount & GST accurately; `MockPaymentAdapter` blocked when `NODE_ENV=production`.

### Phase 7 — Shipping & Fulfillment _(~1 week)_

- **Scope:** `ShippingProvider` interface + `ShiprocketAdapter` + `ManualShippingAdapter` + `MockShippingAdapter`; Serviceability & delivery estimate endpoint; Packing slip & invoice print views; Async `shipment-creation` & `shipment-tracking` workers; Shipping webhook ingestion; Shipped transition deducting `on_hand_sellable` & `reserved`; RTO warehouse receipt workflow; Customer `/track-order` & Admin fulfillment dashboard.
- **Exit Criteria:** Duplicate fulfillment calls never create duplicate Shiprocket shipments; Shiprocket outage gracefully falls back to retries + manual AWB entry; delivered timestamp unlocks return window.

### Phase 8 — Returns, Exchanges & Refunds _(~1–1.5 weeks)_

- **Scope:** Customer self-service return/exchange submission with private bucket photo evidence; Window & eligible-qty enforcement; Admin review/approve/reject UI; Reverse pickup scheduling; Warehouse QC (`SELLABLE` → restock, `DAMAGED` → damaged bucket, `FAIL` → reject); Exchange replacement SKU reservation & price-delta modeling; Partial/full refund approval (step-up MFA) + Razorpay refund API + Credit Note per refund (reusing the Phase 6 generator).
- **Exit Criteria:** Cannot return/exchange more units than delivered; repeated partial refunds sum strictly to ≤ captured amount; restock/damage writes exact `inventory_movements`; Credit Note created immutably per finalized refund.

### Phase 9 — Analytics, CMS, SEO & Marketing _(~1 week)_

- **Scope:** Admin KPI dashboard & operational alerts (revenue, GMV, gross profit when cost present, AOV, RTO, inventory turnover, top products/categories/collections); Admin editor for the Phase 4 homepage CMS & Banner scheduler; FAQ/Policy pages & Store Settings UI; Review submission & moderation; Newsletter + Abandoned cart reminder worker + Back-in-stock waitlist; Consent-aware GA4 & Meta Pixel/CAPI with `event_id` deduplication; DPDP erasure request tool.
- **Exit Criteria:** Zero PII sent to GA4/Meta; purchase events fire once post-confirmation; consent revocation stops tracking scripts; homepage changes reflect immediately via `revalidateTag`.

### Phase 10 — Production Readiness & Launch _(~1 week)_

- **Scope:** Full Playwright E2E suite (desktop + mobile); Security audit (OWASP checklist, dependency scan, CSP test, IDOR/abuse tests); k6 load testing (catalog, search, cart, flash-drop checkout); Accessibility audit (axe + manual keyboard); Sentry alerts + uptime monitors + slow-query check; Docker prod images + Nginx + GitHub Actions deploy pipeline with approval gates; Automated DB backups + **verified restore drill**; Operations Runbook (`DEPLOYMENT.md`, `OPERATIONS_RUNBOOK.md`).
- **Exit Criteria:** Restore drill timed & documented; load test meets latency targets with zero oversells; all critical E2E tests green on staging with real Razorpay Test Mode & Shiprocket sandbox.

### Phase 11 — Future Expansion _(Post-Launch Backlog)_

- Native mobile apps (reusing `/api/v1`), AI styling/size advisor, visual search, loyalty points/store credit, referral program, multi-warehouse routing, WhatsApp commerce, international shipping/multi-currency, POS integration.
