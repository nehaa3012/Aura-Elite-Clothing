# Phase 3 + Experience E3 — Catalog, Variants, Media Pipeline & Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the authoritative, database-backed catalog, variant/SKU matrix generator, color-scoped 2D/360°/GLB/video media pipeline with worker validation, append-only inventory ledger, Admin CRUD/upload UI, CSV import/export, and realistic flagship seed dataset so Phase 4's **Concept A — Obsidian Cinema (Chiaroscuro Flagship)** storefront and Interactive Clothing Rail run 100% on live API + PostgreSQL data.

**Architecture:** Extend PostgreSQL (`packages/db`) with catalog, size guide, dynamic attributes, `media_assets`, color-scoped `product_media`, warehouse, and inventory tables guarded by raw SQL `CHECK` constraints, `UNIQUE NULLS NOT DISTINCT` partial indexes, and `pg_trgm` + trigger-maintained `tsvector` GIN search indexes. Put shared S3/R2/MinIO operations inside a thin backend-only **`packages/storage`** package blocked from frontend imports by ESLint. Land unvalidated presigned uploads strictly in the **private bucket** (`S3_PRIVATE_BUCKET` at `uploads/pending/{uuid}`), validate asynchronously in `apps/worker` (`QUEUE_NAMES.IMAGE_PROCESSING`) with streamed byte caps, and promote only `READY` assets to the public bucket (`S3_BUCKET` at `media/{productId}/{role}/{sha256_12}.{ext}`). Follow canonical `docs/API_SPECIFICATION.md` route paths (`/api/v1/products`, `/categories`, `/collections`, `/search`, `/search/suggest`, `/admin/products/import-csv`, `/admin/products/export-csv`).

**Tech Stack:** Node 22+, TypeScript strict, Prisma 7 (`@prisma/client` generated ESM), PostgreSQL 17 (`pg_trgm` + FTS), Redis 7 + BullMQ, Express 5, Zod 4 + `@asteasolutions/zod-to-openapi`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, `sharp`, `file-type`, `csv-parse`, `csv-stringify`, Next.js 16 App Router (`apps/admin`), Vitest + Supertest.

**Spec:**

- `docs/DATABASE_DESIGN.md` (Sections 3.2, 3.3 — updated `staff_users` FKs per ADR-011)
- `docs/API_SPECIFICATION.md` (Sections 1–3, 4.2, 4.6 — canonical routes & error codes)
- `docs/MEDIA_PIPELINE.md` (Sections 2, 3, 4, 5)
- `docs/IMPLEMENTATION_ROADMAP.md` (Phase 3)
- `docs/EXPERIENCE_ROADMAP.md` (E3)
- `docs/CREATIVE_RESET_REVIEW.md` (Section 5 — Locked Concept A Obsidian Cinema)
- `docs/adr/README.md` (ADR-002, ADR-003, ADR-005, ADR-006, ADR-007, ADR-008, ADR-011, ADR-012, ADR-015, ADR-017)

> **Dependency additions required (justify per `AGENTS.md` Rule 12):**
>
> - `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (in new backend-only `packages/storage` for MinIO locally, Cloudflare R2 / AWS S3 in prod)
> - `sharp` (in `apps/worker` for image decode validation, EXIF/GPS stripping, width/height & dominant color extraction)
> - `file-type` (in `apps/worker` for magic-bytes MIME detection across images and video containers)
> - `csv-parse` + `csv-stringify` (in `apps/worker` / `apps/api` for safe RFC-4180 CSV import & formula-safe export)
> - **Zero** new 3D/GSAP/Lenis packages in `apps/storefront`, `apps/admin`, or `packages/ui`.

---

## End-to-End Master Roadmap (Today → Launch)

| Stage                          | Deliverable                                                                                                                                                                                                                                                                                                           | Connects To                                                                   |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| **Done (Today)**               | `P0` Docs, `P1` Foundation, `P2` Dual Better Auth + MFA + Encrypted Outbox, `E0–E1` Playground + Concept A Obsidian Cinema locked                                                                                                                                                                                     | Clean branch ready for `feature/phase-3-catalog`                              |
| **This Plan (`P3 + E3`)**      | Catalog DB + `media_assets` / color-scoped `product_media` + `packages/storage` + Inventory Ledger + Worker Validator (2D / Video header / 360° / GLB) + Admin CRUD/Uploader + Seed Data (uploaded to MinIO)                                                                                                          | Live `/api/v1/products`, `/categories`, `/collections`, `/search`, `/admin/*` |
| **Next (`P4 + E2 + E4 + E5`)** | `packages/ui` Obsidian Cinema tokens (`Bodoni Moda` + `Inter Tight`, Bone gallery stage), `homepage_sections` CMS read layer, Photographic 2.5D Diagonal Rail + Inspection view, PLP, PDP (3-tier GLB → 360° → Gallery), Search, Wishlist, SEO + `revalidateTag` (consuming `catalog.product.published` outbox event) | Reads live P3 DTOs — zero hardcoded products                                  |
| **Then (`P5 + E6`)**           | Pure `packages/domain` pricing/GST/coupon engine, Guest+Auth carts & merge, Checkout quote + `Idempotency-Key` + ordered SKU lock + reservation expiry, Cart drawer + fly-to-cart + **Calm Mode Checkout (`0 KB` 3D/GSAP/Lenis)**                                                                                     | Concurrency test: 10 buyers, 1 unit → 1 order                                 |
| **Then (`P6`)**                | Razorpay adapter + raw-body HMAC webhooks + late-payment reconciliation + COD + Order/Payment/Fulfillment state machines + sequential FY GST Invoice PDF & Credit Notes + Admin Order Management                                                                                                                      | Full paid order loop                                                          |
| **Then (`P7–P8`)**             | Shiprocket + manual adapters, tracking workers, RTO receipt, Returns/Exchanges w/ private photo bucket, QC restock/damage, partial/full refunds (step-up MFA) + Credit Notes                                                                                                                                          | Post-purchase operations                                                      |
| **Then (`P9–P10`)**            | Admin KPI Dashboard, Homepage CMS drag-and-drop editor (curate rail slots without code), reviews, newsletter/abandoned-cart, consent-aware GA4/Meta, DPDP erasure, Playwright E2E, k6 load test, OWASP audit, backups + **verified restore drill**                                                                    | Production launch                                                             |

---

## Global Constraints

- **Strict TypeScript:** No unjustified `any`, no silenced `@ts-ignore`.
- **Money & BigInt Safety:** `BIGINT` in Postgres for `*_paise` and `size_bytes`. Prisma 7 returns JS `bigint` — convert strictly at repository boundaries via `toSafeInteger(value, label)` (checks `Number.isSafeInteger`). Never float; always `currency: "INR"`.
- **UUIDv7 Primary Keys:** Generated via `generateUuidV7()` from `@aura/utils` (ADR-002).
- **Identity FKs (ADR-011 / ADR-012):** All admin actor FKs (`inventory_movements.actor_staff_id`, `stock_adjustments.approved_by_staff_id`) reference `staff_users(id)` (`ON DELETE RESTRICT`), **not** `users`.
- **Authoritative DB Constraints:** Enforce non-negativity, `on_hand_sellable >= reserved`, `mrp_paise >= selling_price_paise`, `cost_price_paise IS NULL OR cost_price_paise >= 0`, unique normalized `combination_hash`, unique `sku`, `size_bytes > 0`, `triangle_count IS NULL OR triangle_count >= 0`, `UNIQUE NULLS NOT DISTINCT` primary media index, and `poster_asset_id` FK `ON DELETE RESTRICT` in Prisma migrations.
- **Layer Flow & Frontend Isolation:** `Route → Middleware → Controller → Service → Repository → Prisma`. No Prisma inside controllers. Frontends (`storefront`, `admin`) must **never** import `@aura/db`, `@aura/queue`, **`@aura/storage`**, `apps/api`, or `apps/worker` (enforced via `packages/eslint-config/nextjs.mjs`).
- **Private Pending Quarantine (CRITICAL):** Unvalidated presigned PUT uploads land strictly in `S3_PRIVATE_BUCKET` (`uploads/pending/{uuid}`), **never** inside the public anonymous-download bucket `S3_BUCKET`. Only after worker validation passes are bytes promoted to `S3_BUCKET` at `media/{productId}/{role}/{sha256_12}.{ext}` with `Cache-Control: public, max-age=31536000, immutable`. Stream reads in the worker enforce a strict max byte cap before buffering.
- **Transactions & External Calls:** Deterministic SKU lock ordering (`variantId` sorted ascending) inside DB transactions. Never hold DB transactions open during S3/MinIO HTTP calls.
- **Admin Security:** Mount every admin endpoint inside `createAdminRouter` (`Cache-Control: no-store`, strict `Origin`, `requireStaff`). Sensitive mutations (publish/archive, stock adjustment, category delete, CSV import) require `requireRecentMfa()` + append-only `audit_logs`.
- **Public Read Hardening:** Apply `RL_PUBLIC_READ` (120 req/min/IP) on all public catalog/search routes, `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + `ETag` (`304 Not Modified`), and explicit Prisma `select` projections so `costPricePaise` can never leak.
- **3D Optionality & Poster Mandate (ADR-015):** Publishing requires ≥ 1 `READY` 2D `IMAGE` (`GALLERY_PRIMARY`), active SKU, price, category, and compliance fields (`hsnCode`, `countryOfOrigin`, `genericName`, `manufacturerDetails`, `netQuantity`). 3D/360°/video are strictly optional. Every `GLB_MODEL` and `VIDEO` requires `posterAssetId` referencing a `READY` `IMAGE` before storefront use.
- **Upload Security (ADR-017):** Presigned PUT TTL ≤ 5 min, exact `Content-Type` + `Content-Length` bounds. `image/svg+xml` and `text/html` banned. glTF v2 magic `0x46546C67`, version `=== 2`, chunk 0 `JSON` (`0x4E4F534A`), optional chunk 1 `BIN` (`0x004E4942`), exact byte length match, **no trailing polyglot bytes**, **no external or `data:` URIs** in `buffers[].uri` / `images[].uri`, and strict **extension allowlist**.
- **Video Validation Honesty:** Phase 3 implements container magic-bytes/box validation (`MP4 ftyp`, `WebM EBML 0x1A45DFA3`) + 30 MB cap + mandatory poster gate in `video-validator.ts`; full codec/duration transcoding (`ffprobe`/`ffmpeg`) is explicitly deferred until a media transcoding job is approved.

---

## Review Focus

1. **Duplicate / out-of-order variant attribute combinations:** `[size=M, color=Black]` and `[color=Black, size=M]` must produce the identical sorted SHA-256 `combination_hash` and return `409 CONFLICT` instead of creating duplicate SKUs.
2. **Quarantine bypass & spoofed uploads:** Unvalidated uploads land only in `S3_PRIVATE_BUCKET` (never publicly readable). HTML/SVG disguised as `.jpg`, truncated/polyglot `.glb`, `.glb` containing `data:` or external `uri`s, disallowed glTF extensions, or oversized streams exceeding the byte cap must be marked `REJECTED`, deleted from private quarantine, and never copied to `S3_BUCKET`.
3. **Concurrent stock adjustments & uninitialized variant rows:** Two simultaneous negative adjustments (`-4` and `-4` on `on_hand_sellable=6, reserved=2`) must lock rows in ascending `variantId` order and return `200` + `409 INSUFFICIENT_STOCK`. Variant generation creates the default-warehouse `inventory_levels` row (`on_hand_sellable=0`), and adjustments defensively upsert it before `SELECT ... FOR UPDATE` so locking a missing row is impossible.
4. **Draft & cost-price leakage on public endpoints:** Public `/products`, `/products/:slug`, `/categories`, `/collections`, `/search`, and `/search/suggest` must return `404`/empty for `DRAFT`/`UNPUBLISHED`/`ARCHIVED` items, omit `PENDING`/`REJECTED` media, and never serialize `costPricePaise` (enforced via explicit Prisma `select`).
5. **Color-scoped media resolution, primary uniqueness & confirm idempotency:** Sizes `XS–XL` sharing a `color_attribute_value_id` resolve `variant_id` → `color_attribute_value_id` → product default without duplicate gallery rows. A partial `UNIQUE NULLS NOT DISTINCT` index prevents two `is_primary = true` rows per `(product_id, color_attribute_value_id, role)`. Double-calling `POST /admin/media/:id/confirm` transitions atomically `PENDING → PROCESSING` with BullMQ `jobId: mediaAssetId`, and `DELETE /products/:productId/:productMediaId` rejects mismatched `productId` (`404`).

---

## File Structure

### Shared Packages

- Modify: `packages/config/src/index.ts`, `packages/config/src/index.test.ts` (add `S3_*`, optional `S3_ENDPOINT`, reject `minioadmin` in `staging`/`production`)
- Modify: `packages/eslint-config/nextjs.mjs` (block `@aura/storage` and `@aura/storage/*` in frontends)
- Create: `packages/storage/` (`package.json`, `tsconfig.json`, `eslint.config.mjs`, `src/index.ts`, `src/storage.provider.ts`, `src/s3-storage.adapter.ts`, `src/storage.test.ts`)
- Modify: `packages/utils/src/index.ts`, `packages/utils/src/index.test.ts` (add `toSafeInteger(value: bigint, label: string): number` and `escapeCsvCell(value: string): string`)
- Modify: `packages/db/prisma/schema.prisma`, `packages/db/src/index.ts`, `packages/db/prisma/seed.ts`
- Create: `packages/db/prisma/migrations/<ts>_phase3_catalog_media_inventory/migration.sql`
- Create: `packages/domain/src/catalog.ts`, `packages/domain/src/catalog.test.ts` (modify `packages/domain/src/index.ts`)
- Modify: `packages/contracts/src/common/index.ts` (add `PUBLISH_INCOMPLETE`, `MEDIA_INVALID`, `MEDIA_NOT_READY`, `POSTER_REQUIRED` to `apiErrorCodeSchema`)
- Create: `packages/contracts/src/catalog/index.ts`, `packages/contracts/src/media/index.ts`, `packages/contracts/src/inventory/index.ts` (modify `index.ts`, `openapi.ts`, `openapi.test.ts`)
- Modify: `packages/queue/src/index.ts` (add `CATALOG_IMPORT: "catalog-import"`, `MEDIA_CLEANUP: "media-cleanup"`, typed job payloads)
- Modify: `packages/ui/src/index.ts` + pure primitives: `select.tsx`, `textarea.tsx`, `table.tsx`, `badge.tsx`, `modal.tsx`, `drawer.tsx`, `tabs.tsx`, `pagination.tsx` (zero 3D/GSAP)

### Worker (`apps/worker`)

- Create: `apps/worker/src/media/glb-validator.ts` + `glb-validator.test.ts`
- Create: `apps/worker/src/media/image-validator.ts` + `image-validator.test.ts`
- Create: `apps/worker/src/media/video-validator.ts` + `video-validator.test.ts` (scoped MP4 `ftyp` / WebM `EBML` container check + 30 MB cap)
- Create: `apps/worker/src/media/processor.ts` (stream-capped read from `S3_PRIVATE_BUCKET` → validate → promote to `S3_BUCKET` immutable key → delete private pending object)
- Create: `apps/worker/src/media/cleanup.ts` (repeatable BullMQ job pruning stale `PENDING` / `PROCESSING` quarantine rows & objects older than 24h)
- Create: `apps/worker/src/catalog/import-processor.ts` (async CSV import with row-level error report)
- Modify: `apps/worker/src/index.ts`

### API (`apps/api/src/modules/`)

- Create: `categories/`, `collections/`, `attributes/`, `size-guides/`, `products/` (variant matrix + default warehouse `inventory_levels` init + publish gate + `catalog.product.published` outbox event)
- Create: `media/` (presign to `S3_PRIVATE_BUCKET`, atomic idempotent `confirm`, status poll, color-scoped attach/reorder, cross-product-checked detach, `hookCalibration` metadata update)
- Create: `inventory/` (warehouses, levels, ascending-`variantId` `FOR UPDATE` adjustments w/ defensive upsert, `staff_users` actor FK, append-only movements)
- Create: `catalog-public/` (mounts canonical `/api/v1/products`, `/products/:slug`, `/products/:slug/related`, `/categories`, `/categories/:slug`, `/collections`, `/collections/:slug`, `/search`, `/search/suggest` with `RL_PUBLIC_READ`, `Cache-Control` + `ETag`, explicit Prisma `select`)
- Create: `catalog-imports/` (`POST /admin/products/import-csv`, `GET /admin/products/import-csv/:id`, `GET /admin/products/export-csv` with formula-injection escaping)
- Modify: `apps/api/src/modules/admin/admin-router.ts`, `apps/api/src/app.ts`

### Admin UI (`apps/admin/src/`)

- Modify: `apps/admin/src/app/layout.tsx`, `apps/admin/src/app/page.tsx`
- Create: `apps/admin/src/components/admin-shell.tsx` (zero dead links)
- Create: `apps/admin/src/app/{categories,collections,size-guides,inventory,imports,staff,audit-logs}/page.tsx` (minimal read views for `staff` & `audit-logs` reusing Phase 2 endpoints!)
- Create: `apps/admin/src/app/products/page.tsx` & `apps/admin/src/app/products/[id]/page.tsx`

### Infra & Config

- Modify: `docker-compose.yml` (add `MINIO_API_CORS_ALLOW_ORIGIN` env var — verify Chainguard MinIO honors it via preflight `OPTIONS` check)
- Modify: `apps/storefront/next.config.ts` (`images.remotePatterns` for MinIO/CDN + `Content-Security-Policy-Report-Only`) and `apps/admin/next.config.ts` (mirror `images.remotePatterns` for Admin media previews)
- Create: `docs/PHASE_3_PROGRESS.md`, update `docs/PROGRESS.md`

---

## Bite-Sized TDD Tasks

### Task 1: Branch Setup, Config, Helpers, ESLint Guard & Database Schema

**Files:**

- Modify: `packages/config/src/index.ts`, `packages/config/src/index.test.ts`
- Modify: `packages/eslint-config/nextjs.mjs`
- Modify: `packages/utils/src/index.ts`, `packages/utils/src/index.test.ts`
- Modify: `packages/db/prisma/schema.prisma`, `packages/db/src/index.ts`
- Create: `packages/db/prisma/migrations/<ts>_phase3_catalog_media_inventory/migration.sql`
- Test: `apps/api/test/catalog-constraints.test.ts`

**Interfaces:**

- Produces:
  - `ApiEnv` & `WorkerEnv`: `S3_ENDPOINT` (optional — omitted on standard AWS S3, set on MinIO/R2), `S3_REGION`, `S3_BUCKET`, `S3_PRIVATE_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PUBLIC_BASE_URL` (checks reject `local-dev`, `change-me`, **and `minioadmin`** in `staging`/`production`).
  - `toSafeInteger(value: bigint | number, label?: string): number` and `escapeCsvCell(value: string): string` (prefixes `'` when value starts with `=`, `+`, `-`, `@`, `\t`, or `\r`) in `@aura/utils`.
  - Prisma models: `Category`, `Collection`, `SizeGuide`, `SizeGuideMeasurement`, `Attribute`, `AttributeValue`, `Product`, `ProductCategory`, `CollectionProduct`, `Tag`, `ProductTag`, `ProductVariant`, `VariantAttributeValue`, `MediaAsset` (`posterAssetId` FK `ON DELETE RESTRICT`), `ProductMedia`, `Warehouse`, `InventoryLevel`, `InventoryMovement` (`actorStaffId` → `staff_users` `RESTRICT`), `InventoryReservation`, `StockAdjustment` (`approvedByStaffId` → `staff_users` `RESTRICT`), `ImportJob`.

- [ ] **Step 1:** Create branch `feature/phase-3-catalog`.
- [ ] **Step 2:** Write failing tests in `packages/config/src/index.test.ts` (missing `S3_BUCKET` / `S3_PRIVATE_BUCKET` fails; `minioadmin` rejected in `production`/`staging`; omitting `S3_ENDPOINT` succeeds for AWS S3) and `packages/utils/src/index.test.ts` (`toSafeInteger` converts safe `bigint`, throws above `Number.MAX_SAFE_INTEGER`; `escapeCsvCell` neutralizes `=cmd`, `+1`, `-1`, `@SUM`, `\t`, `\r`).
- [ ] **Step 3:** Implement config, `@aura/utils` helpers, and add `"@aura/storage"`, `"@aura/storage/*"` to `packages/eslint-config/nextjs.mjs`. Run unit tests → PASS.
- [ ] **Step 4:** Update `packages/db/prisma/schema.prisma` & `packages/db/src/index.ts`. Declare `searchVector Unsupported("tsvector")? @map("search_vector")` on `Product` (maintained by a `BEFORE INSERT OR UPDATE` trigger so Prisma writes never touch it and `db:check-drift` stays clean).
- [ ] **Step 5:** Create migration (`prisma migrate dev --name phase3_catalog_media_inventory --create-only`) and append raw SQL:
  - `CREATE EXTENSION IF NOT EXISTS pg_trgm;`
  - `CHECK (mrp_paise >= selling_price_paise AND selling_price_paise >= 0)` on `products` and `product_variants`
  - `CHECK (cost_price_paise IS NULL OR cost_price_paise >= 0)` on `product_variants`
  - `CHECK (on_hand_sellable >= 0 AND reserved >= 0 AND damaged >= 0 AND on_hand_sellable >= reserved)` on `inventory_levels`
  - `CHECK (quantity > 0)` on `inventory_reservations`
  - `CHECK (size_bytes > 0)` and `CHECK (triangle_count IS NULL OR triangle_count >= 0)` on `media_assets`
  - Partial unique index `CREATE UNIQUE INDEX warehouses_single_default_idx ON warehouses (is_default) WHERE is_default = true;`
  - Postgres 17 primary media uniqueness: `CREATE UNIQUE INDEX product_media_single_primary_idx ON product_media (product_id, color_attribute_value_id, role) NULLS NOT DISTINCT WHERE is_primary = true;`
  - `search_vector` `BEFORE INSERT OR UPDATE` trigger + `GIN(search_vector)` + `GIN(title gin_trgm_ops)`
  - Trigger blocking `UPDATE`/`DELETE` on `inventory_movements`
- [ ] **Step 6:** Apply migration, run `pnpm db:generate`, and run **`pnpm --filter @aura/db db:check-drift`**. Verify exit `0`; if any raw SQL construct causes Prisma 7 `migrate diff` noise, adjust schema representation until `db:check-drift` is cleanly green (document any exact Prisma 7 note).
- [ ] **Step 7:** Write & run `apps/api/test/catalog-constraints.test.ts` testing every `CHECK`, `UNIQUE`, `NULLS NOT DISTINCT`, `staff_users` FK `RESTRICT`, `poster_asset_id` `RESTRICT`, and append-only `inventory_movements` trigger.
- [ ] **Step 8:** Commit `feat(db): add phase 3 catalog, media_assets, and inventory schema with constraints`.

---

### Task 2: Pure Domain Helpers (`@aura/domain`)

**Files:**

- Create: `packages/domain/src/catalog.ts`, `packages/domain/src/catalog.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**

- Produces:
  - `computeCombinationHash(pairs: ReadonlyArray<{ attributeId: string; attributeValueId: string }>): string`
  - `slugify(input: string): string`
  - `checkPublishCompleteness(input): { ok: boolean; missing: string[] }` (3D/360°/video strictly optional)
  - `resolveColorScopedMedia(rows, { colorAttributeValueId, variantId }): ResolvedMediaBundle` (strictly `READY` assets; precedence: `variant_id` → `color_attribute_value_id` → product default; drops `GLB_MODEL`/`VIDEO` lacking a `READY` `posterAssetId`)

- [ ] **Step 1:** Write failing unit tests covering order-independent `combination_hash`, slug normalization, publish gate with/without 3D, and color-scoped resolution precedence (Review Focus #1 & #5).
- [ ] **Step 2:** Run `pnpm --filter @aura/domain test` → FAIL.
- [ ] **Step 3:** Implement `packages/domain/src/catalog.ts` (zero framework/DB imports).
- [ ] **Step 4:** Re-run `pnpm --filter @aura/domain test` → PASS.
- [ ] **Step 5:** Commit `feat(domain): add variant combination hash, publish gate, and color-scoped media resolver`.

---

### Task 3: Strict Zod Contracts, Error Codes & OpenAPI 3.1 (`@aura/contracts`)

**Files:**

- Modify: `packages/contracts/src/common/index.ts`
- Create: `packages/contracts/src/catalog/index.ts`, `packages/contracts/src/media/index.ts`, `packages/contracts/src/inventory/index.ts`
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/openapi.ts`, `packages/contracts/src/openapi.test.ts`

**Interfaces:**

- Produces:
  - Added to `apiErrorCodeSchema`: `"PUBLISH_INCOMPLETE"`, `"MEDIA_INVALID"`, `"MEDIA_NOT_READY"`, `"POSTER_REQUIRED"`.
  - Strict `.strict()` Zod schemas for categories, collections, attributes/values, size guides, products, variants, canonical public routes (`/products`, `/products/:slug`, `/products/:slug/related`, `/categories`, `/categories/:slug`, `/collections`, `/collections/:slug`, `/search`, `/search/suggest`), `media_assets`, `product_media`, `hookCalibrationSchema`, `turntable360ManifestSchema`, inventory levels/adjustments/movements, and CSV import/export DTOs.

- [ ] **Step 1:** Write failing tests verifying `.strict()` rejects tampered keys (`costPricePaise`, `validationStatus`), rejects `image/svg+xml`, enforces `12–72` turntable frames, validates new error codes, and checks every canonical endpoint in `createOpenApiDocument()`.
- [ ] **Step 2:** Implement contracts + register OpenAPI paths.
- [ ] **Step 3:** Run `pnpm --filter @aura/contracts test` → PASS.
- [ ] **Step 4:** Commit `feat(contracts): add catalog, media, inventory schemas and error codes`.

---

### Task 4: Shared `@aura/storage` Package & BullMQ Media Validation Workers

**Files:**

- Create: `packages/storage/` (`package.json`, `tsconfig.json`, `eslint.config.mjs`, `src/storage.provider.ts`, `src/s3-storage.adapter.ts`, `src/index.ts`, `src/storage.test.ts`)
- Modify: `packages/queue/src/index.ts` (add `CATALOG_IMPORT`, `MEDIA_CLEANUP`)
- Create: `apps/worker/src/media/glb-validator.ts` + `glb-validator.test.ts`
- Create: `apps/worker/src/media/image-validator.ts` + `image-validator.test.ts`
- Create: `apps/worker/src/media/video-validator.ts` + `video-validator.test.ts`
- Create: `apps/worker/src/media/processor.ts`, `apps/worker/src/media/cleanup.ts`
- Modify: `apps/worker/src/index.ts`
- Test: `apps/worker/test/media-processor.test.ts`

**Interfaces:**

- Produces in `@aura/storage`:
  - `StorageProvider`: `createPresignedPut({ bucket, key, contentType, contentLength, expiresInSeconds })`, `getObjectBytesWithLimit({ bucket, key, maxBytes })` (streams & aborts immediately if `> maxBytes`, preventing OOM), `putImmutableObject({ bucket, key, body, contentType, cacheControl })`, `deleteObject({ bucket, key })`, `getPublicUrl(key)`.
  - `createS3StorageAdapter(env)`: configures `forcePathStyle: Boolean(env.S3_ENDPOINT)` for MinIO/R2, omits endpoint override on AWS S3.
- Produces in `apps/worker/src/media/`:
  - `validateGlbBinary(buffer, limits)`: magic `0x46546C67`, version `=== 2`, chunk 0 `JSON` (`0x4E4F534A`), optional chunk 1 `BIN` (`0x004E4942`), exact byte length match, **zero trailing polyglot bytes**, reject **all** `buffers[].uri` / `images[].uri` (external AND `data:` URIs), strict extension allowlist (`KHR_materials_sheen`, `KHR_texture_transform`, `KHR_draco_mesh_compression`, `EXT_meshopt_compression`, `EXT_texture_webp`, `KHR_texture_basisu`, `KHR_materials_clearcoat`, `KHR_materials_specular`, `KHR_materials_ior`, `KHR_materials_unlit`), tri/texture caps.
  - `validateAndNormalizeImage(buffer, declaredMime)`: `file-type` magic check (blocks HTML/SVG), `sharp` decode + max pixel dims + EXIF/GPS strip + dominant color hex.
  - `validateVideoHeader(buffer, declaredMime)`: `file-type` magic + `MP4 ftyp` / `WebM EBML (0x1A45DFA3)` container header + 30 MB cap (duration/transcode probing explicitly deferred).
  - `processMediaValidationJob`: reads from `S3_PRIVATE_BUCKET` via `getObjectBytesWithLimit`, validates, promotes to `S3_BUCKET` at `media/{productId}/{role}/{sha256_12}.{ext}` with `Cache-Control: public, max-age=31536000, immutable`, updates `READY` (or `REJECTED` + error), and always deletes the private pending object.
  - `cleanupStalePendingMedia`: repeatable job removing orphaned `PENDING` / `PROCESSING` quarantine objects & rows older than 24h — **deletes strictly from `S3_PRIVATE_BUCKET` only** (never touches promoted objects in `S3_BUCKET`).

- [ ] **Step 1:** Scaffold `packages/storage` and install `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`. Write & pass `storage.test.ts` (including stream abort on oversized object).
- [ ] **Step 2:** Install `sharp` and `file-type` in `apps/worker`. Write failing tests for `glb-validator.test.ts` (valid minimal glTF v2 passes; bad magic, v1, truncated, trailing polyglot bytes, `data:image/svg+xml` URI, external `uri`, unknown extension, over tri-cap all fail), `image-validator.test.ts` (spoofed HTML/SVG rejected, real JPEG/PNG/WebP passes w/ EXIF stripped), and `video-validator.test.ts` (MP4/WebM header passes, arbitrary bytes fail).
- [ ] **Step 3:** Implement all three validators; run worker unit tests → PASS.
- [ ] **Step 4:** Implement `processor.ts` and `cleanup.ts`; wire `IMAGE_PROCESSING` + repeatable `MEDIA_CLEANUP` into `apps/worker/src/index.ts`.
- [ ] **Step 5:** Write & pass `apps/worker/test/media-processor.test.ts` against real Postgres + Redis + in-memory `StorageProvider` verifying private→public promotion, private object deletion, and `REJECTED` cleanup (Review Focus #2).
- [ ] **Step 6:** Commit `feat(storage,worker): add @aura/storage and media/glTF v2 quarantine validation`.

---

### Task 5: Admin Catalog CRUD, Variant Matrix & Publish Gate API (`apps/api`)

**Files:**

- Create: `apps/api/src/modules/{categories,collections,attributes,size-guides,products}/{*.repository,*.service,*.controller,*.routes}.ts`
- Modify: `apps/api/src/modules/admin/admin-router.ts`
- Test: `apps/api/test/admin-catalog.test.ts`

**Interfaces:**

- Mounted inside `createAdminRouter` (`requireRecentMfa()` on publish/archive/delete; `audit_logs` on all mutations):
  - `GET/POST/PATCH /admin/categories`, `/admin/collections`, `/admin/attributes` (`+ /:id/values`), `/admin/size-guides`
  - `GET/POST /admin/products`, `GET/PATCH /admin/products/:id`, `POST /admin/products/:id/variants/generate`, `PATCH /admin/variants/:variantId`, `POST /admin/products/:id/publish`, `POST /admin/products/:id/unpublish`, `POST /admin/products/:id/archive`
- Variant matrix generation creates each variant's **default-warehouse `inventory_levels` row (`on_hand_sellable: 0`)** inside the same DB transaction.
- `publish` / `unpublish` writes a **`catalog.product.published`** / **`catalog.product.unpublished`** row to `outbox_events` in the same DB transaction (ready for Phase 4's `revalidateTag` webhook).
- All `BigInt` fields converted through `toSafeInteger()`.

- [ ] **Step 1:** Write failing integration tests in `apps/api/test/admin-catalog.test.ts`: auth/MFA guards, order-independent `combination_hash` conflict (`409`), default warehouse `inventory_levels` row auto-created per variant, `422 PUBLISH_INCOMPLETE` with exact `missing` details, publish succeeds with 2D-only (no 3D required), `outbox_events` row emitted, `audit_logs` written.
- [ ] **Step 2:** Implement modules following `Route → Middleware → Controller → Service → Repository → Prisma`.
- [ ] **Step 3:** Run `pnpm --filter @aura/api test admin-catalog` → PASS.
- [ ] **Step 4:** Commit `feat(api): add admin catalog CRUD, variant generator, and publish gate`.

---

### Task 6: Media Presign (Quarantine) & Color-Scoped Attachment API (`apps/api`)

**Files:**

- Create: `apps/api/src/modules/media/{media.repository,service,controller,routes}.ts`
- Modify: `apps/api/src/modules/admin/admin-router.ts`, `apps/api/src/app.ts`
- Test: `apps/api/test/admin-media.test.ts`

**Interfaces:**

- Under `/api/v1/admin/media/*`:
  - `POST /presign`: validates MIME + size bounds, blocks SVG/HTML, accepts `productId` and `role`, creates `PENDING` `media_assets` row pointing at **`S3_PRIVATE_BUCKET` `uploads/pending/{uuid}`** (storing `productId`/`role` in metadata/job payload for promotion to `media/{productId}/{role}/{sha256_12}.{ext}`), returns 5-min presigned PUT URL + `mediaAssetId`.
  - `POST /:id/confirm`: **atomic idempotent transition** (`UPDATE media_assets SET validation_status = 'PROCESSING' WHERE id = $1 AND validation_status = 'PENDING'`), enqueues `QUEUE_NAMES.IMAGE_PROCESSING` with `jobId: mediaAssetId`. Repeat calls return current state cleanly (`200`/`202`) without duplicate jobs.
  - `GET /:id`: status poll (`PENDING`/`PROCESSING`/`READY`/`REJECTED` + `validationError`).
  - `PATCH /:id/metadata`: updates validated `hookCalibration` JSON (`hookX`, `apexY`, `widthScale`, `needsSvgHook`, `detailOrigin`).
  - `POST /products/:productId/attach`: enforces `POSTER_REQUIRED` (`422`) when attaching `GLB_MODEL` or `VIDEO` without a `READY` `posterAssetId`.
  - `PATCH /products/:productId/reorder`.
  - `DELETE /products/:productId/:productMediaId`: verifies `productMedia.productId === params.productId` (else `404`).

- [ ] **Step 1:** Write failing tests covering private bucket presign, SVG rejection, idempotent double-`confirm` (1 BullMQ job created), `POSTER_REQUIRED` enforcement, color-scoped attachment, and cross-product `DELETE` returning `404` (Review Focus #5).
- [ ] **Step 2:** Implement `media` module and mount in `createAdminRouter`.
- [ ] **Step 3:** Run `pnpm --filter @aura/api test admin-media` → PASS.
- [ ] **Step 4:** Commit `feat(api): add quarantined media presign, idempotent confirm, and color-scoped attach`.

---

### Task 7: Authoritative Inventory Ledger & Canonical Public Catalog API (`apps/api`)

**Files:**

- Create: `apps/api/src/modules/inventory/{inventory.repository,service,controller,routes}.ts`
- Create: `apps/api/src/modules/catalog-public/{catalog-public.repository,service,controller,routes}.ts`
- Modify: `apps/api/src/modules/admin/admin-router.ts`, `apps/api/src/app.ts`
- Test: `apps/api/test/inventory-ledger.test.ts`, `apps/api/test/public-catalog.test.ts`

**Interfaces:**

- Admin `/api/v1/admin/inventory/*`: `GET /warehouses`, `GET /` (SKU levels + low-stock filter), `POST /adjustments` (`requireRecentMfa()`, defensive `INSERT ... ON CONFLICT DO NOTHING` for `inventory_levels` before `SELECT ... FOR UPDATE ORDER BY variant_id ASC`, writes `stock_adjustments` w/ `approvedByStaffId` + append-only `inventory_movements` w/ `actorStaffId` + `audit_logs` in one transaction), `GET /:levelId/movements`.
- Public canonical routes (per `docs/API_SPECIFICATION.md`, `storefrontCors`, **`RL_PUBLIC_READ` 120 req/min/IP**, **`Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + `ETag` / `304`**, **explicit Prisma `select` projections** excluding `costPricePaise`):
  - `GET /api/v1/products`, `GET /api/v1/products/:slug`, `GET /api/v1/products/:slug/related`
  - `GET /api/v1/categories`, `GET /api/v1/categories/:slug`
  - `GET /api/v1/collections`, `GET /api/v1/collections/:slug`
  - `GET /api/v1/search`, `GET /api/v1/search/suggest`

- [ ] **Step 1:** Write failing concurrency test (2 parallel `-4` adjustments on `on_hand_sellable=6, reserved=2` → **1 `200`, 1 `409 INSUFFICIENT_STOCK`**; also test adjusting a variant with no existing level row safely upserts first) (Review Focus #3).
- [ ] **Step 2:** Write failing public catalog tests: draft returns `404`, `costPricePaise` absent on every endpoint, `PENDING`/`REJECTED` media omitted, typo-tolerant `pg_trgm` `"blzer"` finds `"Unlined Linen Blazer"`, `ETag` returns `304`, and exceeding `RL_PUBLIC_READ` returns `429 RATE_LIMITED` (Review Focus #4).
- [ ] **Step 3:** Implement both modules and mount in `app.ts` + `admin-router.ts`.
- [ ] **Step 4:** Run both integration test suites → PASS.
- [ ] **Step 5:** Commit `feat(api): add inventory ledger and canonical public catalog/search routes`.

---

### Task 8: Async CSV Import/Export & Flagship Seed Dataset (Uploaded to MinIO)

**Files:**

- Create: `apps/worker/src/catalog/import-processor.ts` (install `csv-parse`, `csv-stringify`)
- Create: `apps/api/src/modules/catalog-imports/{routes,controller,service,repository}.ts`
- Modify: `apps/worker/src/index.ts`, `apps/api/src/modules/admin/admin-router.ts`
- Modify: `packages/db/prisma/seed.ts`
- Test: `apps/worker/test/catalog-import.test.ts`

**Interfaces:**

- Canonical routes: `POST /api/v1/admin/products/import-csv` (`requireRecentMfa()`), `GET /api/v1/admin/products/import-csv/:id`, `GET /api/v1/admin/products/export-csv` (streams CSV with every cell passed through `escapeCsvCell()`).

- [ ] **Step 1:** Write failing tests: valid CSV rows create products/variants + `RECEIVE` movements; invalid rows record row-level error report; exported CSV escapes formula-injection strings (`=1+1`, `@SUM(A1)`).
- [ ] **Step 2:** Implement CSV import worker + admin routes.
- [ ] **Step 3:** Update idempotent `packages/db/prisma/seed.ts`:
  - Default warehouse `BLR-01` (Bengaluru `KA`), categories (`Outerwear`, `Tailoring`, `Knitwear`, `Trousers`, `Evening`), collections (`Obsidian Cinema AW26`, `Flagship Rail`), attributes (`color` swatches, `size`: `XS–XL` + `28–36`), 2 size guides.
  - All 5 flagship garments from `apps/playground/src/data/studio-catalog.ts` in integer paise, HSN placeholders flagged for CA review (BD-01), initial stock (`RECEIVE` movements).
  - **Uploads the 5 local garment images & transparent cutouts from `apps/playground/public/studio/` into MinIO (`S3_BUCKET`) via `@aura/storage`** (idempotent by `sha256_12`), tags `metadata_json` with `{ isTemporaryPlaceholder: true, hookCalibration: { hookX, apexY, widthScale, needsSvgHook } }`, and verifies zero 404s.
- [ ] **Step 4:** Run `pnpm db:seed` twice → confirms idempotent; run `catalog-import.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(catalog): add formula-safe CSV import/export and MinIO-backed flagship seed`.

---

### Task 9: Pure Admin UI Primitives & Full Operations Console (`@aura/ui` + `apps/admin`)

**Files:**

- Modify: `packages/ui/src/index.ts` + pure primitives (`select.tsx`, `textarea.tsx`, `table.tsx`, `badge.tsx`, `modal.tsx`, `drawer.tsx`, `tabs.tsx`, `pagination.tsx`)
- Modify: `apps/admin/src/app/layout.tsx`, `apps/admin/src/app/page.tsx`
- Create: `apps/admin/src/components/admin-shell.tsx`
- Create: `apps/admin/src/app/{categories,collections,size-guides,inventory,imports,staff,audit-logs}/page.tsx`
- Create: `apps/admin/src/app/products/page.tsx`, `apps/admin/src/app/products/[id]/page.tsx`

- [ ] **Step 1:** Build pure accessible `@aura/ui` primitives (verify zero `three`/`gsap`/`lenis` in `packages/ui` and `apps/admin`).
- [ ] **Step 2:** Build `AdminShell` wrapped in `StaffGuard` with **zero dead links**: Overview, Products, Categories, Collections, Size Guides, Inventory, CSV Imports, Staff, Audit Logs.
- [ ] **Step 3:** Build Categories, Collections, Size Guides, plus minimal read views for Staff (`GET /admin/staff`) and Audit Logs (`GET /admin/audit-logs`).
- [ ] **Step 4:** Build Products list + Product Editor (`/products/[id]`): compliance form, Variant Matrix generator, Color-scoped Media Uploader (presign to private bucket → confirm → poll `PENDING/PROCESSING/READY/REJECTED`, transparent cutout rail hook preview saving `hookX`/`apexY`, optional 360° & `.glb` + required poster picker), Publish Completeness Checklist + `useStepUp()` publish button.
- [ ] **Step 5:** Build Inventory page (SKU levels, low-stock badges, adjustment modal w/ `useStepUp()`, movement ledger drawer) and CSV Import/Export page.
- [ ] **Step 6:** Verify `pnpm --filter @aura/admin lint && pnpm --filter @aura/admin typecheck && pnpm --filter @aura/admin build` + inspect visually in Chrome DevTools MCP (`1440×900` + tablet/mobile).
- [ ] **Step 7:** Commit `feat(admin): add catalog, media uploader, inventory, staff and audit views`.

---

### Task 10: MinIO CORS, Storefront CSP Report-Only & Full Phase 3 Verification

**Files:**

- Modify: `docker-compose.yml` (add `MINIO_API_CORS_ALLOW_ORIGIN: "http://localhost:3000,http://localhost:3001"` on `minio` service — verify Chainguard image honors it)
- Modify: `apps/storefront/next.config.ts` (`images.remotePatterns` for MinIO/CDN + `Content-Security-Policy-Report-Only`) and `apps/admin/next.config.ts` (mirror `images.remotePatterns` for Admin media previews)
- Create: `docs/PHASE_3_PROGRESS.md`, update `docs/PROGRESS.md`

- [ ] **Step 1:** Recreate MinIO container and verify CORS preflight (`curl -i -X OPTIONS` with `Origin: http://localhost:3000`) returns `Access-Control-Allow-Origin`; verify `uploads/pending/*` is **not** anonymously readable (`403`) on `aura-elite-private` while promoted `media/*` returns `200` + `Cache-Control: public, max-age=31536000, immutable`.
- [ ] **Step 2:** Run full repo verification:
      `pnpm format:check && pnpm lint && pnpm typecheck && pnpm --filter @aura/db db:check-drift && pnpm test && pnpm build`
- [ ] **Step 3:** Live Docker end-to-end smoke test: sign in to Admin (`:3001`) with MFA → create product → generate variants → upload valid image + corrupt `.glb` (verify `REJECTED` & deleted from private bucket!) + valid `.glb` + poster → publish → confirm `GET /api/v1/products/:slug` returns live DTO with zero `costPricePaise`, `READY` media only, `hookCalibration`, `ETag`, and `Cache-Control`, plus `catalog.product.published` row in `outbox_events`.
- [ ] **Step 4:** Update `docs/PROGRESS.md` + `docs/PHASE_3_PROGRESS.md` and present Phase 3 Completion Report per `AGENTS.md`.
