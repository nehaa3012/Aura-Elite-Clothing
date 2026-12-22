# AGENTS.md — Engineering Rules for Aura Elite Clothing

Operating guide for AI coding agents and human contributors working in this repository.

## Project Context

**Aura Elite Clothing** is a production-grade, single-brand Indian D2C fashion e-commerce platform built as a **modular monolith + separate worker** inside a **pnpm + Turborepo monorepo**:

- `apps/storefront` — Customer website (Next.js 16 App Router, port `3000`)
- `apps/admin` — Operations dashboard (Next.js 16 App Router, port `3001`)
- `apps/api` — Versioned REST API (`/api/v1`, Express 5, port `4000`)
- `apps/worker` — BullMQ processors + Transactional Outbox relay (internal process)
- `packages/*` — `db`, `domain`, `contracts`, `api-client`, `ui`, `config`, `logger`, `queue`, `email-templates`, `utils`, `eslint-config`, `typescript-config`

Read `docs/ARCHITECTURE.md`, `docs/DATABASE_DESIGN.md`, `docs/SECURITY.md`, and `docs/IMPLEMENTATION_ROADMAP.md` before modifying domain logic or database schema.

## Non-Negotiable Rules

1. **Strict TypeScript:** No unjustified `any`, no silenced `@ts-ignore`, keep strict mode flags enabled.
2. **Money = Integer Paise:** Never use floating-point arithmetic for prices, discounts, taxes, shipping, or refunds. Always use integer paise (`BIGINT`/`number` safe integer) + explicit `currency` (`INR`). Use `packages/domain` for all financial math and largest-remainder allocations.
3. **Never Trust Client Values:** Recompute totals, discounts, GST, shipping, and eligibility server-side. Never accept `status`, `price`, or `paymentSuccess` from clients as authoritative.
4. **Database Is Authoritative:** PostgreSQL is the sole source of truth for inventory, orders, and payments—never Redis. Enforce critical invariants (`on_hand_sellable >= reserved`, non-negativity, uniqueness) with DB `CHECK` constraints and partial indexes in Prisma migrations.
5. **Respect Layer Boundaries:**
   - Frontends (`storefront`, `admin`) must **never** import `packages/db`, `packages/queue`, `apps/api`, `apps/worker`, or server secrets (`NEXT_PUBLIC_` never holds secrets).
   - `packages/domain` has **zero** imports from Express, Prisma, Redis, or vendor SDKs.
   - API module flow: `Route → Middleware → Controller → Service → Repository → Prisma`. No Prisma inside controllers.
6. **Transactions & External Calls:** Wrap critical state/inventory/order mutations in PostgreSQL transactions with deterministic SKU lock ordering (`variantId` sorted ascending). **Never** hold DB transactions open during external HTTP calls (Razorpay, Shiprocket, S3, Resend).
7. **Outbox & Idempotency:** Emit async side effects via `outbox_events` in the same DB transaction as state changes. Require `Idempotency-Key` on checkout/payment/refund/fulfillment mutations and deduplicate webhooks in `webhook_events` using raw-body HMAC verification.
8. **State Machines Only:** Never allow arbitrary PATCH updates to `order_status`, `payment_status`, `fulfillment_status`, or return status. Route every transition through the domain state machine and append to history tables.
9. **Provider Isolation:** External vendors (Razorpay, Shiprocket, S3/R2, Resend, SMS/WhatsApp) must stay behind adapter interfaces. Guard mock adapters so they **crash on startup** if enabled when `NODE_ENV=production`.
10. **Security First:** Argon2id passwords (`m=19456, t=2, p=1`), Better Auth `1.7.31` with separate customer (`aec_cust`, `CUSTOMER_AUTH_SECRET`) and staff (`aec_admin`, versioned `STAFF_AUTH_SECRET`) instances/tables and host-only signed `HttpOnly` cookies (session tokens stored unhashed, protected by cookie signature; `bearer` plugin stays off), mandatory TOTP MFA for all staff with Redis replay guard and 15-minute step-up checks, strict `Origin` check on all cookie mutations (no separate CSRF token endpoints), strict Zod `.strict()` schemas in `packages/contracts`, parameterized queries only (no `$queryRawUnsafe`/`$executeRawUnsafe`), Pino PII + URL query-string redaction, `Cache-Control: no-store` on all auth/private/admin routes, Redis fail-closed (`503`).
11. **Zero Fabrications:** Never invent credentials, mock production API successes, skip verification, or claim tests passed unless actually run. Keep docs and ADRs updated when architectural decisions change.
12. **Incremental Phases:** Do not implement future phases out of order or introduce unapproved dependencies (explain rationale before adding packages).
13. **Experience, 3D & Motion Boundaries (ADR-013–017):** Keep `packages/ui` and `apps/admin` completely free of `three`, `@react-three/fiber`, `gsap`, and `lenis`. The 3D engine consumes read-only `@aura/contracts` DTOs and emits intent callbacks only—it never owns prices, stock, cart, or auth state. Every 3D/video asset requires a `READY` static poster fallback, every `<Canvas>` sits behind `CapabilityGate` + `WebGLBoundary` (max 1 active WebGL context per viewport), and 100% of products must remain purchasable without WebGL. Preserve **Calm Mode Checkout** (`0 KB` Three.js, GSAP ScrollTrigger, or Lenis on `/checkout`). Respect `prefers-reduced-motion` everywhere.
14. **Playground Isolation & Asset QA:** Prototype GSAP/R3F/Spline experiments inside the isolated dev-only `apps/playground` workspace—never inside production `apps/storefront` routes or `package.json`. Never ship raw AI-generated 3D meshes (Meshy/Tripo) without Blender retopology, PBR refinement, and worker glTF v2 validation. Self-host WASM decoders under `/public/decoders/`.
15. **External MCP Safety & Visual Verification:** Never send `.env` files, credentials, secrets, DB dumps, or customer PII to external MCP servers. Always ask before consuming paid generation credits (Meshy, Tripo, Higgsfield, Spline exports). Inspect rendered storefront/3D UI visually in Chrome DevTools / Playwright against `docs/PERFORMANCE_BUDGET.md` before marking tasks done.

## Phase Completion Report Format

At the end of every implementation phase, report:

1. Implementation summary
2. Files created & modified
3. Architecture decisions / ADRs added
4. Database changes & migrations
5. API endpoints added/changed
6. Test results (commands actually executed + pass/fail output)
7. Local run commands
8. Known limitations, security notes & pending dependencies
9. Next phase proposal (wait for review before proceeding)
