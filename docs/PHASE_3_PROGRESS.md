# Phase 3 + Experience E3 Progress Tracker — Catalog, Variants, Media Pipeline & Inventory

**Branch:** `feature/phase-3-catalog`  
**Plan:** [docs/superpowers/plans/phase-3-catalog-media-inventory.md](superpowers/plans/phase-3-catalog-media-inventory.md)  
**Specs:** [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | [API_SPECIFICATION.md](API_SPECIFICATION.md) | [MEDIA_PIPELINE.md](MEDIA_PIPELINE.md) | [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md)  
**Execution Mode:** Subagent-driven (fresh implementer + independent reviewer gate per task)

## Summary

|  #  | Task                                                         | Status   | Review   | Commit    | Notes                                                                                  |
| :-: | :----------------------------------------------------------- | :------- | :------- | :-------- | :------------------------------------------------------------------------------------- |
|  1  | Branch setup, config, helpers, ESLint guard & DB schema      | **Done** | Approved | `ce35bec` | `S3_*`, `minioadmin` check, `toSafeInteger`, `escapeCsvCell`, `db:check-drift` exit 0  |
|  2  | Pure domain helpers (`@aura/domain`)                         | **Done** | Approved | `c320abd` | `combination_hash`, publish gate, color-scoped media resolver (21/21 passing)          |
|  3  | Strict Zod contracts, error codes & OpenAPI 3.1              | **Done** | Approved | `46b8cc6` | `PUBLISH_INCOMPLETE`, `MEDIA_*`, `POSTER_REQUIRED`, `storageKey` hardened (18/18)      |
|  4  | Shared `@aura/storage` & BullMQ media/glTF v2 workers        | **Done** | Approved | `8d55f70` | Private quarantine, stream cap, GLB/image/video, lock & safe errors (2 fix rds)        |
|  5  | Admin Catalog CRUD, variant generator & publish gate API     | **Done** | Approved | `beec496` | Full audit snapshots, fail-fast default warehouse, outbox events (5/5 passing)         |
|  6  | Media presign (`productId`, private) & color-scoped attach   | **Done** | Approved | `cc7694c` | Private quarantine, idempotent confirm, reorder/poster guards, audited (11/11)         |
|  7  | Authoritative inventory ledger & canonical public catalog    | **Done** | Approved | `a135218` | `approvedByStaffId`, `FOR UPDATE`, `RL_PUBLIC_READ`, `ETag`, explicit `select` (12/12) |
|  8  | Formula-safe CSV import/export & MinIO-backed flagship seed  | **Done** | Approved | `3480064` | 5 active garments, 69 variants, 10 MinIO assets HTTP 200, stream/INT4 hardened         |
|  9  | Pure `@aura/ui` primitives & full `apps/admin` console       | **Done** | Approved | `9a0c7b1` | 16/16 routes built, rail hook preview, uploader/poster guards fixed (Fix Rd 1)         |
| 10  | MinIO CORS, Storefront/Admin `next/image` & CSP, full verify | **Done** | Approved | `01ed544` | CORS (`:3000`/`:3001`), private `403`, public `200 immutable`, CI 232/232              |

**Completed:** 10 / 10 tasks (100%)

## Inline Execution Notes Tracked

- [x] **Field naming (`approvedByStaffId`):** Consistently use `approvedByStaffId` (`approved_by_staff_id`) across Prisma, contracts, API, and tests (Task 1, Task 3, Task 7).
- [x] **`productId` + `role` on presign & safe cleanup bucket:** Pass `productId` and `role` in `POST /admin/media/presign` (and confirm/job payload); `cleanup.ts` deletes strictly from `S3_PRIVATE_BUCKET` for rows still in `PENDING`/`PROCESSING` > 24h (Tasks 4 & 6).
- [x] **`images.remotePatterns` in Admin:** Mirror MinIO/CDN `images.remotePatterns` into `apps/admin/next.config.ts` alongside `apps/storefront/next.config.ts` (Tasks 9 & 10 done).
- [x] **Prisma 7 `db:check-drift` verification:** Confirm raw SQL constraints, `NULLS NOT DISTINCT` index, `pg_trgm`, trigger-maintained `search_vector`, and append-only `inventory_movements` trigger pass `pnpm --filter @aura/db db:check-drift` (Task 1 — exit `0`, `No difference detected.`).

## Review Findings & Resolution Log

- **Task 1 (`ce35bec`) — Approved:** 0 Critical, 0 Important. Minor notes carried forward: (1) guard `AttributeValue` deletion and validate `attributeValue.attributeId === attributeId` in Task 5 service layer; (2) consider adding FK indexes on `media_assets(poster_asset_id)` & `inventory_reservations(inventory_level_id)` in a later hardening migration.
- **Task 2 (`c320abd`) — Approved:** 0 Critical, 0 Important. Pure domain module with zero forbidden imports, locale-independent sorting, canonical JSON tuple hashing, and pre-bucketing poster/READY filtering.
- **Task 3 (`ece77f1` + `46b8cc6`) — Approved (Fix Round 1/5):** 1 Important (`createCsvImportBodySchema.storageKey` lacked traversal/control-char rejection) fixed in `46b8cc6` and re-review approved. 18/18 passing.
- **Task 4 (`4426725` + `abf3c85` + `8d55f70`) — Approved (Fix Round 2/5):** Caught & fixed GLB JPEG fill-byte/`images[].mimeType`/nested extensions, duplicate-job race via Redis lock, raw `err.message` sanitization/transient retry, narrow `NoSuchKey`, and deferred pending delete. `@aura/storage` 10/10, `@aura/worker` 45/45.
- **Task 5 (`0416305` + `beec496`) — Approved (Fix Round 1/5):** Added 29-field `toProductAuditSnapshot` & fail-fast `409 CONFLICT` when default warehouse missing in `generateVariants`. 5/5 `admin-catalog` passing. _(Note: pre-existing `audit.service.ts` `/code/i` regex strips `hsnCode`/`code` — track for final review.)_
- **Task 6 (`08e143a` + `cc7694c`) — Approved (Fix Round 1/5):** Fixed `reorder` primary `READY`/non-`REJECTED` guard, `metadata` blocking `posterAssetId: null` on attached `GLB_MODEL`/`VIDEO`, and `audit_logs` on `presign`/`confirm`. 11/11 `admin-media` passing.
- **Task 7 (`a135218`) — Approved:** 0 Critical, 0 Important. Concurrency `-4` race (`1x 200`, `1x 409`), defensive upsert, `RL_PUBLIC_READ`, `ETag`/`304`, explicit Prisma `select`, typo-tolerant `pg_trgm`. 12/12 passing.
- **Task 8 (`e14cfce` + `3480064`) — Approved (Fix Round 1/5):** Fixed `streamCatalogCsvExport` abort/error handling & CSV `INT4` bounds on `weightGrams`/`initialStock`. Seed verified twice idempotently (5 active products, 69 variants, 10 MinIO assets HTTP 200). Worker `catalog-import` 7/7, API `catalog-imports` 5/5.
- **Task 9 (`a746e37` + `9a0c7b1`) — Approved (Fix Round 1/5):** Fixed first `GALLERY_PRIMARY` `422 MEDIA_NOT_READY` upload race, cross-color `handleSetPrimary` demotion + non-`READY` guard, and `GLB_MODEL`/`VIDEO` pre-upload poster check + modal error banner. `@aura/ui` clean, `@aura/admin` 16/16 routes built.
- **Task 10 (`01ed544`) — Approved:** MinIO CORS honored on Chainguard (`:3000` GET & `:3001` PUT `204` + ACAO; disallowed omitted), private `403`, public `200` + `immutable`. `lint` 27/27, `typecheck` 27/27, `db:check-drift` exit 0, `test` 232/232, `build` 16/16, live API smoke test green.

## Open Follow-Ups Carried Into Phase 4 / Hardening

- **Authenticated Admin visual QA:** Click-through in Chrome DevTools MCP (`1440×900` + tablet/mobile) with live MFA login, product create, valid image + corrupt `.glb` (`REJECTED`) + valid `.glb` + poster, and publish.
- **CSV presign endpoint:** Add `POST /admin/products/import-csv/presign` (currently `/imports` accepts a pre-uploaded `uploads/pending/...` `storageKey`).
- **Pre-existing audit regex:** Narrow `SENSITIVE_KEY_PATTERN` (`/code/i`) in `apps/api/src/modules/audit/audit.service.ts` so `hsnCode`, `defaultHsnCode`, and `code` are not redacted from `audit_logs`.
- **Self-hosted WASM decoders:** Place Draco/Meshopt/KTX2 decoders under `apps/storefront/public/decoders/` during Phase E5 when Three.js production viewer lands.
- **Production build env:** Export `S3_PUBLIC_BASE_URL` at `next build` time in staging/prod so `<MEDIA_ORIGIN>` is baked into `images.remotePatterns` and CSP.
