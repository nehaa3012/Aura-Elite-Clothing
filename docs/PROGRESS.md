# Aura Elite Clothing — Progress Tracker

**Last verified:** 20 Dec 2026, commit `6796ef6`. **Now in:** Phase 1 (finishing). **Next:** Phase 2.

How to use this file: tick a box only after the work has been run and checked, then update the summary table. The full scope and exit criteria for each phase are in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

## Summary

| Phase | What it delivers                  | Roadmap estimate | Done    | Status           |
| :---- | :-------------------------------- | :--------------- | :------ | :--------------- |
| 0     | Documentation and architecture    | —                | 11 / 12 | Sign-off pending |
| 1     | Project foundation and tooling    | 3–5 days         | 12 / 16 | **In progress**  |
| 2     | Login, sessions, staff roles      | 4–6 days         | 0 / 9   | Not started      |
| 3     | Products, variants, images, stock | 1.5–2 weeks      | 0 / 9   | Not started      |
| 4     | Customer website                  | 1.5–2 weeks      | 0 / 9   | Not started      |
| 5     | Cart, pricing, coupons, checkout  | 1.5–2 weeks      | 0 / 8   | Not started      |
| 6     | Payments, invoices, orders        | 1.5–2 weeks      | 0 / 8   | Not started      |
| 7     | Shipping                          | 1 week           | 0 / 7   | Not started      |
| 8     | Returns, exchanges, refunds       | 1–1.5 weeks      | 0 / 7   | Not started      |
| 9     | Analytics, CMS, marketing         | 1 week           | 0 / 7   | Not started      |
| 10    | Testing, security, launch         | 1 week           | 0 / 8   | Not started      |

**Overall: about 5% of the build.** This weights each phase by the midpoint of its roadmap estimate (about 65 working days for a senior team, Phases 1–10) and counts Phase 1 as 75% done. No customer or admin feature exists yet.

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
- [ ] Sign off the 5 ADRs still marked "Proposed": 002, 004, 006, 009, 010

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
- [x] GitHub Actions CI (passing on `main`)
- [x] Lint, typecheck, build and 13 tests pass
- [x] Lint blocks frontends from importing the database package
- [ ] **First database migration.** None exists, so the README's setup leaves no tables and seeding fails
- [ ] **Apps read the root `.env`.** The API and seed script currently fail after following the README
- [ ] **Docker services all start.** The `minio/minio` and `minio/mc` images can no longer be pulled
- [ ] **Finish the compatibility check.** Argon2id and the OpenAPI generator are not installed or tested

## Phase 2 — Login, sessions and roles

- [ ] User, session, role and token tables, with migration
- [ ] Customer register, login, logout, refresh
- [ ] Email verification and password reset
- [ ] CSRF protection and rate limiting
- [ ] Admin login with MFA and recovery codes
- [ ] Roles, permissions and access checks
- [ ] Audit log
- [ ] Emails sent through the outbox and worker
- [ ] Integration tests on real Postgres and Redis, also in CI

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
- [ ] Homepage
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
- [ ] Last-unit test: 10 buyers, exactly 1 order

## Phase 6 — Payments and orders

- [ ] Payment interface with Razorpay and mock adapters
- [ ] Pay, verify and retry
- [ ] Razorpay webhooks with duplicate protection
- [ ] Late-payment reconciliation
- [ ] Cash on delivery
- [ ] Order, payment and fulfilment state machines
- [ ] GST invoice PDFs and order emails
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
- [ ] Refunds and GST credit notes

## Phase 9 — Analytics, CMS and marketing

- [ ] Admin KPI dashboard and alerts
- [ ] Homepage CMS and banner scheduling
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

## Document gaps to fix

| Gap                                                                                             | Fix before |
| :---------------------------------------------------------------------------------------------- | :--------- |
| MFA recovery codes are required but have no table; MFA setup and recovery have no API endpoints | Phase 2    |
| No endpoint is specified for issuing the CSRF token                                             | Phase 2    |
| Architecture shows admin login at `/auth/login`; the API spec uses `/admin/auth/login`          | Phase 2    |
| Login and account screens are not clearly assigned: Phase 2 lists backend work only             | Phase 2    |
| Size guide unit allows `CM` or `INCH` but defaults to `IN`, which is invalid                    | Phase 3    |
| Phase 4's homepage needs CMS data, but the CMS is in Phase 9                                    | Phase 4    |
| Cart drawer and checkout pages are designed but not in any phase's scope                        | Phase 5    |
| GST example uses 12%; apparel has been 5% up to ₹2,500 per piece and 18% above since Sept 2025  | Phase 5    |
| Partial cancellation is in Phase 6, but the credit notes it can need are in Phase 8             | Phase 6    |
| Invoices: the diagram allows many per order, the table allows one                               | Phase 6    |
