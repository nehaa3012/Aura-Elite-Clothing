# Aura Elite Clothing — Progress Tracker

**Last verified:** 21 Dec 2026, on macOS with Node 26. **Now in:** **Phase 0–3 & Experience E0–E1, E3 Complete** (branch `feature/phase-3-catalog`). **Visual Direction locked:** **Concept A — Obsidian Cinema (Chiaroscuro Flagship)** paired with luminous Bone studio stage for rail/PLP/PDP/checkout. **Next:** **Phase 4 + E2, E4, E5** (Storefront design system tokens, CMS homepage, Photographic 2.5D Diagonal Rail, PLP, PDP 3-tier viewer, Search, Wishlist, SEO + `revalidateTag`).

How to use this file: tick a box only after the work has been run and checked, then update the summary table. Full scope and exit criteria: [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) and [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md).

## Summary

| Phase | What it delivers                  | Roadmap estimate | Done    | Status                                   |
| :---- | :-------------------------------- | :--------------- | :------ | :--------------------------------------- |
| 0     | Documentation and architecture    | —                | 12 / 12 | **Complete**                             |
| 1     | Project foundation and tooling    | 3–5 days         | 16 / 16 | **Complete**                             |
| 2     | Login, sessions, admin access     | 4–6 days         | 11 / 11 | **Complete**                             |
| 3     | Products, variants, images, stock | 1.5–2 weeks      | 9 / 9   | **Complete** ([P3](PHASE_3_PROGRESS.md)) |
| 4     | Customer website                  | 1.5–2 weeks      | 0 / 9   | Not started                              |
| 5     | Cart, pricing, coupons, checkout  | 1.5–2 weeks      | 0 / 9   | Not started                              |
| 6     | Payments, invoices, orders        | 1.5–2 weeks      | 0 / 10  | Not started                              |
| 7     | Shipping                          | 1 week           | 0 / 7   | Not started                              |
| 8     | Returns, exchanges, refunds       | 1–1.5 weeks      | 0 / 7   | Not started                              |
| 9     | Analytics, CMS, marketing         | 1 week           | 0 / 7   | Not started                              |
| 10    | Testing, security, launch         | 1 week           | 0 / 8   | Not started                              |

### Experience Engineering Track (Parallel — E0–E7)

Detailed scope, risks, MCP governance, and acceptance criteria: [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md).

| Phase | What it delivers                            | Roadmap estimate | Done    | Status                                         |
| :---- | :------------------------------------------ | :--------------- | :------ | :--------------------------------------------- |
| E0    | Creative direction, 3D/motion/media docs    | —                | 11 / 11 | **Complete**                                   |
| E1    | Isolated `apps/playground` PoCs & benchmark | 4–6 days         | 6 / 6   | **Complete** ([E1](EXPERIENCE_E1_PROGRESS.md)) |
| E2    | Extended design system & Figma specs        | 4–5 days         | 0 / 4   | Not started                                    |
| E3    | 3D/360° media schema, validation & CDN      | 4–6 days         | 5 / 6   | **Complete** (decoders in E5)                  |
| E4    | Motion system & editorial storefront UI     | 1–1.5 weeks      | 0 / 6   | Not started (w/ P4)                            |
| E5    | Interactive rack & 360° garment viewer      | 1.5 weeks        | 0 / 5   | Not started (w/ P4)                            |
| E6    | Fly-to-cart, calm checkout & perf/VR QA     | 5–7 days         | 0 / 5   | Not started (w/ P5+)                           |
| E7    | AI virtual try-on, AR, runway drops         | Post-launch      | 0 / 4   | Backlog (w/ P11)                               |

**Overall: about 27% of the commerce build** (17.75 / 65 working days across Phases 1–10; 48 / 106 checklist items including Phase 0 docs). Experience track E0–E1 & E3 (22 / 43 checklist items) are complete; **Phase 4 + E2/E4/E5** is the next active build phase.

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
- [x] Approve the last 2 proposed ADRs: 009 (needed before Phase 3) and 010 (needed before Phase 6) — confirmed 20 Dec 2026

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

Detailed tracker: [PHASE_3_PROGRESS.md](PHASE_3_PROGRESS.md).

- [x] Catalog, size guide and inventory tables with database constraints
- [x] Attributes and the variant/SKU generator
- [x] Publish completeness check
- [x] Image upload and validation
- [x] Stock levels, movement ledger and adjustments
- [x] Admin screens: products, categories, collections
- [x] Admin screens: size guides, inventory
- [x] CSV import and export
- [x] Realistic seed data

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

## Experience Engineering Track Checklist (E0–E7)

### E0 — Creative Direction & Architecture

- [x] Repository, docs, schema, and ADR audit completed
- [x] R3F v9 / React 19 and `@gsap/react` compatibility verified via Context7
- [x] [CREATIVE_DIRECTION.md](CREATIVE_DIRECTION.md) with 6 distinct homepage concepts & matrix
- [x] [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) reconciling existing `theme.css` tokens
- [x] [MOTION_SYSTEM.md](MOTION_SYSTEM.md) library ownership & reduced-motion contract
- [x] [THREE_D_ARCHITECTURE.md](THREE_D_ARCHITECTURE.md) SSR-first WebGL islands & `apps/playground`
- [x] [MEDIA_PIPELINE.md](MEDIA_PIPELINE.md) CLO 3D/Blender/AI/360° → GLB → CDN & Phase 3 schema plan
- [x] [PERFORMANCE_BUDGET.md](PERFORMANCE_BUDGET.md) CWV, bundle, GPU/VRAM, and checkout caps
- [x] [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md) E0–E7 plan, risks & 12-tool MCP governance
- [x] Owner selects primary homepage concept (_The Atelier Rail_ + full-site concept map for Concepts 2–6)
- [x] Approve proposed ADRs 009, 010, and 013–017

### E1 — Experience Playground & Feasibility PoCs

Detailed tracker & measured asset benchmarks: [EXPERIENCE_E1_PROGRESS.md](EXPERIENCE_E1_PROGRESS.md).

- [x] Isolated `apps/playground` workspace created (zero experimental deps added to `apps/storefront` / `apps/admin` / `packages/ui`)
- [x] Interactive clothing rack hanger physics PoC (`/rack-poc`, 4 Blender 5.3.1 GLBs, brushed-brass rail, swatches, reduced-motion fallback)
- [x] 360° GLB viewer vs. image-sequence turntable PoC (`/viewer-360-poc`, 24-frame `304 KB` JPEG sequence, `20px` detail hotspots)
- [x] Real-time PBR colourway switching PoC (`fabric_primary` / `fabric_trim` smooth lerp)
- [x] GSAP ScrollTrigger + Lenis hero choreography PoC (`/scroll-hero-poc`, reduced-motion parity)
- [x] Fly-to-cart arc + Cart drawer (`/fly-to-cart-poc`) & Concepts 4–6 preview (`/concepts-preview`) verified via Chrome DevTools MCP

### E2 — Visual Design System & Figma Specs

- [ ] Approved homepage/PLP/PDP/Cart/Checkout designs aligned in Figma
- [ ] Additive tokens added to `packages/ui/src/styles/theme.css`
- [ ] Accessible pure UI primitives built in `packages/ui` (zero 3D/GSAP imports)
- [ ] WCAG 2.2 AA contrast & admin bundle verified

### E3 — 3D/360° Media Pipeline & CDN (Synced w/ Phase 3)

- [x] `media_assets` & color-scoped `product_media` Prisma schema + constraints
- [x] Zod `.strict()` contracts for 3D/360° metadata & manifests
- [x] Worker glTF v2 magic-bytes/chunk/URI validation & mandatory poster gate
- [x] Admin optional GLB/360° uploader with validation status badges
- [ ] MinIO/R2 CORS, immutable `Cache-Control`, self-hosted decoders & storefront CSP _(CORS, immutable headers, & CSP Report-Only done; self-hosted WASM decoders land in E5 w/ Three.js)_
- [x] Sample 3D/360° catalog seed assets verified _(5 flagship studio garments & cutouts uploaded to MinIO w/ `hookCalibration`; Blender GLBs ready in `apps/playground` for E5)_

### E4 — Motion System & Editorial Storefront UI (Synced w/ Phase 4)

- [ ] `MotionPreferencesProvider` & desktop-only `SmoothScrollProvider` (Lenis)
- [ ] Extended CMS `homepage_sections` read layer & cinematic hero
- [ ] Dynamic Header/MegaMenu, PLP (swatches, hover alt, animated filters)
- [ ] Editorial PDP gallery, size guide, Legal Metrology, sticky mobile ATC
- [ ] Search, Wishlist, Account shell & calm route transitions
- [ ] `prefers-reduced-motion` and Chrome DevTools layout-thrash checks passed

### E5 — Signature 3D Experiences (Synced w/ Phase 4–5)

- [ ] `WebGLBoundary`, `CapabilityGate` & kill-switch feature flags
- [ ] Production `InteractiveClothingRack` with keyboard mirror & static fallback
- [ ] Production `GarmentViewer360` (GLB → 360° sequence → static gallery)
- [ ] Real-time PBR colour switching & `frameloop="demand"`
- [ ] Single WebGL context, `webglcontextlost` recovery & 5-route heap check passed

### E6 — Cart Choreography, Checkout Calm & QA (Synced w/ Phase 5–6 & P10)

- [ ] GSAP Flip fly-to-cart arc & reduced-motion announcement fallback
- [ ] Premium slide-over Cart Drawer with free-shipping bar & drift alerts
- [ ] Bundle check verifies `0 KB` Three.js / ScrollTrigger / Lenis on `/checkout`
- [ ] Lighthouse CI & Chrome DevTools visual audit green (desktop + mobile)
- [ ] Playwright visual regression, reduced-motion & WebGL-disabled E2E green

### E7 — Post-Launch Experience Innovation (Phase 11 Backlog)

- [ ] `VirtualTryOnProvider` adapter behind DPDP consent & 24h TTL purge
- [ ] iOS `.usdz` AR Quick Look / Android Scene Viewer
- [ ] Seasonal 3D showroom / runway capsule microsites
- [ ] High-tier desktop cloth wind/drape shader upgrades
