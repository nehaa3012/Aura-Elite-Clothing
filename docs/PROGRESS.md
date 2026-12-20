# Aura Elite Clothing — Progress Tracker

**Last verified:** 20 Dec 2026, on macOS with Node 26. **Now in:** Phase 2 complete (pending live browser walkthrough with local `.env`). **Next:** Phase 3 (Catalog & Inventory) after ADR-009 sign-off.

How to use this file: tick a box only after the work has been run and checked, then update the summary table. The full scope and exit criteria for each phase are in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

## Summary

| Phase | What it delivers                  | Roadmap estimate | Done    | Status           |
| :---- | :-------------------------------- | :--------------- | :------ | :--------------- |
| 0     | Documentation and architecture    | —                | 11 / 12 | 2 decisions open |
| 1     | Project foundation and tooling    | 3–5 days         | 16 / 16 | **Complete**     |
| 2     | Login, sessions, admin access     | 4–6 days         | 11 / 11 | **Complete**     |
| 3     | Products, variants, images, stock | 1.5–2 weeks      | 0 / 9   | Not started      |
| 4     | Customer website                  | 1.5–2 weeks      | 0 / 9   | Not started      |
| 5     | Cart, pricing, coupons, checkout  | 1.5–2 weeks      | 0 / 9   | Not started      |
| 6     | Payments, invoices, orders        | 1.5–2 weeks      | 0 / 10  | Not started      |
| 7     | Shipping                          | 1 week           | 0 / 7   | Not started      |
| 8     | Returns, exchanges, refunds       | 1–1.5 weeks      | 0 / 7   | Not started      |
| 9     | Analytics, CMS, marketing         | 1 week           | 0 / 7   | Not started      |
| 10    | Testing, security, launch         | 1 week           | 0 / 8   | Not started      |

**Overall: about 6% of the build.** This weights each phase by the midpoint of its roadmap estimate (about 65 working days for a senior team, Phases 1–10). No customer or admin feature exists yet.

Phase 11 (mobile apps, loyalty, AI features and so on) is post-launch and is not counted.

## Phase 0 — Documentation

- [x] Business PRD
- [x] Technical PRD
- [x] Architecture
- [x] Database design
- [x] API specification
- [x] Security
- [x] UI/UX guidelines
- [x] Roadmap
- [x] Testing strategy
- [x] AGENTS.md
- [x] ADR index
- [ ] Approve the last 2 proposed ADRs: 009 (needed before Phase 3) and 010 (needed before Phase 6)

## Phase 1 — Foundation

- [x] Git, pnpm workspace and Turborepo
- [x] Four app shells: storefront, admin, API, worker
- [x] Twelve shared packages set up (most are still minimal)
- [x] `.env.example`
- [x] Environment validation; mock payment and shipping blocked in production
- [x] Logger with private data redaction
- [x] `/health/live` and `/health/ready` (real Postgres and Redis: `200` when up, `503` when stopped)
- [x] Prisma 7 base schema (2 tables)
- [x] Husky and lint-staged
- [x] GitHub Actions CI, passing on `main`
- [x] Lint, typecheck, build and 18 tests pass
- [x] Lint blocks frontends from importing the database package
- [x] First database migration, with a schema drift check in CI
- [x] All apps read the root `.env`, and `pnpm dev` starts all four
- [x] Docker services start, with ports that can be changed in `.env`
- [x] Argon2id and OpenAPI generation proven on this stack by tests

## Phase 2 — Login, sessions and admin access

Decided in ADR-011 and ADR-012: Better Auth `1.7.31`, separate customer and staff setups, mandatory MFA for all admins, no staff role tables. Detailed tracker: [PHASE_2_PROGRESS.md](PHASE_2_PROGRESS.md).

- [x] Better Auth proven with Prisma 7 and Postgres, and the auth docs updated to match
- [x] Customer, staff, session, two-factor and append-only audit tables, with migration
- [x] Customer sign-up, login, logout, session check and `/me`
- [x] Email verification and password reset (frontend URLs, single-use tokens)
- [x] Strict `Origin` check and Redis rate limiting (fail-closed)
- [x] Admin login with mandatory MFA, TOTP replay guard and backup codes
- [x] Admin route protection (`createAdminRouter`), step-up MFA, staff management API (no role tables per ADR-012)
- [x] Append-only audit log with secret redaction
- [x] Encrypted emails sent through the outbox and worker (`nodemailer` SMTP + Resend)
- [x] Login, password reset, account and admin MFA screens (builds verified; live browser check pending `.env`)
- [x] Integration tests on real Postgres and Redis, and dual test DBs wired in CI

## Phase 3 — Catalog and inventory

- [ ] Catalog, size guide and inventory tables with database constraints
- [ ] Attributes and the variant/SKU generator
- [ ] Publish completeness check
- [ ] Image upload and validation
- [ ] Stock levels, movement ledger and adjustments
- [ ] Admin screens: products, categories, collections
- [ ] Admin screens: size guides, inventory
- [ ] CSV import and export
- [ ] Realistic seed data

## Phase 4 — Customer website

- [ ] Design system and shared components
- [ ] Homepage, with its CMS tables, read API and seeded content
- [ ] Product listing with filters and sorting
- [ ] Product page
- [ ] Search and suggestions
- [ ] Wishlist
- [ ] Account area
- [ ] SEO and cache refresh on publish
- [ ] Accessibility and Core Web Vitals targets met

## Phase 5 — Cart and checkout

- [ ] Pricing engine: discounts, GST, shipping, COD fee
- [ ] Guest and customer carts, merged on login
- [ ] Coupons with safe usage limits
- [ ] Addresses and PIN validation
- [ ] Checkout quote
- [ ] Order creation with stock reservation and idempotency
- [ ] Automatic release of expired reservations
- [ ] Cart and checkout screens
- [ ] Last-unit test: 10 buyers, exactly 1 order

## Phase 6 — Payments and orders

- [ ] Payment interface with Razorpay and mock adapters
- [ ] Pay, verify and retry
- [ ] Razorpay webhooks with duplicate protection
- [ ] Late-payment reconciliation
- [ ] Cash on delivery
- [ ] Order, payment and fulfilment state machines
- [ ] GST invoice PDFs and order emails
- [ ] GST credit notes
- [ ] Payment and order confirmation screens
- [ ] Admin order management

## Phase 7 — Shipping

- [ ] Shipping interface with Shiprocket, manual and mock adapters
- [ ] PIN serviceability and delivery estimate
- [ ] Packing slips and invoice print views
- [ ] Shipment creation and tracking workers
- [ ] Shipping webhooks
- [ ] Returned-to-origin handling
- [ ] Order tracking page and admin fulfilment screen

## Phase 8 — Returns, exchanges and refunds

- [ ] Customer return and exchange requests with photos
- [ ] Return window and quantity rules
- [ ] Admin review screen
- [ ] Reverse pickup
- [ ] Quality check and restock
- [ ] Exchange reservation and price difference
- [ ] Refunds, each with a credit note

## Phase 9 — Analytics, CMS and marketing

- [ ] Admin KPI dashboard and alerts
- [ ] Homepage CMS editor and banner scheduling
- [ ] FAQ, policy pages and store settings
- [ ] Review submission and moderation
- [ ] Newsletter, cart reminders, back-in-stock alerts
- [ ] GA4 and Meta tracking with consent
- [ ] Customer data erasure tool

## Phase 10 — Launch readiness

- [ ] Playwright end-to-end suite
- [ ] Security audit
- [ ] Load tests
- [ ] Accessibility audit
- [ ] Monitoring and alerts
- [ ] Production Docker images and deploy pipeline
- [ ] Backups with a tested restore
- [ ] Deployment and operations runbooks

## Decisions needed from the business

| ID    | Decision                                                      | Needed before |
| :---- | :------------------------------------------------------------ | :------------ |
| BD-01 | GST registration, HSN codes and tax slabs (confirm with a CA) | Phase 5       |
| BD-04 | Cash on delivery: limit, fee, OTP                             | Phase 5       |
| BD-05 | Shipping rates and free-shipping threshold                    | Phase 5       |
| BD-06 | How long checkout holds stock (default 15 minutes)            | Phase 5       |
| BD-08 | Domain, support email, social handles, photography            | Phase 4       |
| BD-03 | Return window, non-returnable items, pickup fee               | Phase 8       |
| BD-07 | Exchange price difference and store credit                    | Phase 8       |
| BD-02 | Legal name, address, Grievance Officer                        | Phase 9       |
