# Phase 3 + Experience E3 Progress Tracker — Catalog, Variants, Media Pipeline & Inventory

**Branch:** `feature/phase-3-catalog`  
**Plan:** [docs/superpowers/plans/phase-3-catalog-media-inventory.md](superpowers/plans/phase-3-catalog-media-inventory.md)  
**Specs:** [DATABASE_DESIGN.md](DATABASE_DESIGN.md) | [API_SPECIFICATION.md](API_SPECIFICATION.md) | [MEDIA_PIPELINE.md](MEDIA_PIPELINE.md) | [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md)  
**Execution Mode:** Subagent-driven (fresh implementer + independent reviewer gate per task)

## Summary

|  #  | Task                                                         | Status      | Review | Commit | Notes                                                                           |
| :-: | :----------------------------------------------------------- | :---------- | :----- | :----- | :------------------------------------------------------------------------------ |
|  1  | Branch setup, config, helpers, ESLint guard & DB schema      | In Progress | —      | —      | `S3_*`, `minioadmin` check, `toSafeInteger`, `escapeCsvCell`, `db:check-drift`  |
|  2  | Pure domain helpers (`@aura/domain`)                         | Pending     | —      | —      | `combination_hash`, publish gate, color-scoped media resolver                   |
|  3  | Strict Zod contracts, error codes & OpenAPI 3.1              | Pending     | —      | —      | Adds `PUBLISH_INCOMPLETE`, `MEDIA_*`, `POSTER_REQUIRED`, canonical routes       |
|  4  | Shared `@aura/storage` & BullMQ media/glTF v2 workers        | Pending     | —      | —      | Private quarantine, stream cap, GLB/image/video validators, safe cleanup        |
|  5  | Admin Catalog CRUD, variant generator & publish gate API     | Pending     | —      | —      | Creates default warehouse level `0`, emits `catalog.product.published`          |
|  6  | Media presign (`productId`, private) & color-scoped attach   | Pending     | —      | —      | Atomic `PENDING→PROCESSING` confirm, `jobId: mediaAssetId`, cross-product check |
|  7  | Authoritative inventory ledger & canonical public catalog    | Pending     | —      | —      | `approvedByStaffId`, `FOR UPDATE`, `RL_PUBLIC_READ`, `ETag`, explicit `select`  |
|  8  | Formula-safe CSV import/export & MinIO-backed flagship seed  | Pending     | —      | —      | Uploads 5 studio placeholders to MinIO w/ `hookCalibration`                     |
|  9  | Pure `@aura/ui` primitives & full `apps/admin` console       | Pending     | —      | —      | Zero dead links (`staff` & `audit-logs` read views included)                    |
| 10  | MinIO CORS, Storefront/Admin `next/image` & CSP, full verify | Pending     | —      | —      | Full CI check + live Docker E2E smoke test                                      |

**Completed:** 0 / 10 tasks (0%)

## Inline Execution Notes Tracked

- [ ] **Field naming (`approvedByStaffId`):** Consistently use `approvedByStaffId` (`approved_by_staff_id`) across Prisma, contracts, API, and tests (Task 1, Task 3, Task 7).
- [ ] **`productId` + `role` on presign & safe cleanup bucket:** Pass `productId` and `role` in `POST /admin/media/presign` (and confirm/job payload); `cleanup.ts` deletes strictly from `S3_PRIVATE_BUCKET` for rows still in `PENDING`/`PROCESSING` > 24h (Tasks 4 & 6).
- [ ] **`images.remotePatterns` in Admin:** Mirror MinIO/CDN `images.remotePatterns` into `apps/admin/next.config.ts` alongside `apps/storefront/next.config.ts` (Tasks 9 & 10).
- [ ] **Prisma 7 `db:check-drift` verification:** Confirm raw SQL constraints, `NULLS NOT DISTINCT` index, `pg_trgm`, trigger-maintained `search_vector`, and append-only `inventory_movements` trigger pass `pnpm --filter @aura/db db:check-drift` (Task 1).

## Review Findings & Resolution Log

_Updated as each task completes its independent review gate._
