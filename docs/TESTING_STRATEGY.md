# Aura Elite Clothing — Testing Strategy

## 1. Testing Pyramid & Tooling

| Layer                          | Tooling                                                             | Environment                               | Target Focus                                                                                                                                                 |
| :----------------------------- | :------------------------------------------------------------------ | :---------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit Tests**                 | Vitest                                                              | Pure Node (fast, no IO)                   | `packages/domain` — pricing, GST slabs, largest-remainder discount allocation, state machine transitions, coupon eligibility, return qty math, RBAC policies |
| **Integration Tests**          | Vitest + Supertest + Testcontainers (or CI Postgres/Redis services) | **Real PostgreSQL & Redis**               | Auth/MFA/sessions, DB `CHECK` constraints, cart merge, inventory locking & concurrency, idempotency keys, Razorpay webhooks, outbox relay, BullMQ processors |
| **Component / Contract Tests** | Vitest + Testing Library + Zod contract checks                      | jsdom / Node                              | Complex form validation, size/color variant matrix selector, OpenAPI schema sync                                                                             |
| **End-to-End Tests**           | Playwright                                                          | Full stack (Docker infra + mock adapters) | Critical revenue flows on Desktop (`1440×900`) & Mobile (`390×844`)                                                                                          |
| **Security & Abuse Tests**     | Vitest + Supertest + axe-core                                       | Staging / CI                              | IDOR, privilege escalation, CSRF bypass, price tampering, webhook tampering, duplicate bursts                                                                |
| **Load & Concurrency Tests**   | k6                                                                  | Staging                                   | Catalog browse, search, cart updates, 50–100 VU checkout spike on last-SKU product                                                                           |

> **Golden Rule:** Never claim a test passed unless it was actually executed and its output inspected. Do not mock PostgreSQL when testing transactions, row locks, or `CHECK` constraints.

---

## 2. Critical Unit Test Coverage (`packages/domain`)

- GST reverse calculation from tax-inclusive MRP (intra-state `CGST+SGST` vs inter-state `IGST`, odd paise remainder).
- Apparel tax-slab threshold crossing (e.g., discount pushing taxable unit value below/above slab cutoff).
- Order-level fixed & percentage discount allocation summing strictly to original discount across N items.
- Partial refund calculation matching exact prorated tax + net amount across sequential refunds (0 paise drift).
- Legal & illegal transitions for all 4 state machines (`ORDER`, `PAYMENT`, `FULFILLMENT`, `RETURN`).
- Coupon eligibility matrix (expiry, min cart value, first-order only, prepaid only, max discount cap).
- Return/exchange eligibility (delivered timestamp + return window, non-returnable override, prior returns).

---

## 3. Critical Integration & Failure Scenario Matrix

| Scenario                                      | Test Assertion                                                                                                                                                         |
| :-------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Concurrent purchase of last SKU**           | 10 parallel `POST /checkout/orders` for `qty=1` when `on_hand=1` → exactly 1 succeeds (`201`), 9 return `409 INSUFFICIENT_STOCK`, final DB `reserved=1, on_hand=1`.    |
| **Duplicate checkout retry**                  | 5 parallel requests with identical `Idempotency-Key` → exactly 1 `Order` row created; all return identical order response.                                             |
| **Duplicate webhook delivery**                | Send identical Razorpay `payment.captured` payload twice (concurrently) → 1 `webhook_events` row, 1 `payment_events` row, 1 `outbox_events` row, both return `200`.    |
| **Tampered webhook signature**                | Mutate 1 byte of raw JSON body → `400/401`, zero DB mutations.                                                                                                         |
| **Payment succeeds after reservation expiry** | Expire reservation (`EXPIRED`, stock released), deliver `payment.captured` webhook → flags `LATE_PAYMENT_CONFLICT` and triggers reconciliation/re-alloc or refund job. |
| **Price changes during checkout**             | Admin updates SKU price between `/quote` and `/orders` → `409 PRICE_CHANGED` with fresh quote; order not created with stale price.                                     |
| **Coupon limit race**                         | 5 parallel checkouts with coupon `usage_limit=1` → exactly 1 succeeds redeeming coupon; 4 reject with `422 COUPON_INVALID`.                                            |
| **Worker crash mid-job**                      | Kill/fail job after external call stub (e.g. shipment created) → retry checks `providerShipmentId` and completes idempotently without double shipment.                 |
| **Shipping provider timeout**                 | Shiprocket stub returns `504` → exponential backoff retries scheduled; order remains `PACKED`, never stuck in phantom `SHIPPED`.                                       |
| **IDOR access attempt**                       | Customer A requests Customer B's `/orders/:id`, `/me/addresses/:id`, `/returns/:id` → `404` or `403`.                                                                  |
| **Privilege escalation**                      | Customer token calls `/admin/orders`; `CUSTOMER_SUPPORT` role calls `POST /admin/orders/:id/refunds` → `403`.                                                          |
| **Mock adapter production guard**             | Boot API with `NODE_ENV=production` and `PAYMENT_PROVIDER=mock` → process exits non-zero.                                                                              |

---

## 4. Playwright End-to-End Scenarios

1. Customer registration, email verify (via Mailpit API), login & logout.
2. Browse homepage → PLP category/size/color/price filters (verify URL sync) → PDP.
3. Select valid color & size variant → Add to bag (verify blocked without variant).
4. Guest cart → Login → Verify cart merged accurately.
5. Apply coupon → Verify authoritative discount & free-shipping bar.
6. Online checkout success (mock Razorpay) → Order confirmation & email in Mailpit.
7. Failed payment recovery → Retry payment on same order → Confirmed.
8. COD checkout → Order confirmed with `payment_status=PENDING` (not `CAPTURED`).
9. Admin MFA login → Create product with color/size matrix & upload image → Publish → Verify visible on Storefront.
10. Admin fulfillment → Pack → Create shipment → Mark shipped/delivered → Customer tracks order.
11. Customer submits return request with image → Admin approves → QC sellable → Restock & partial/full refund.
12. Customer submits size exchange → Replacement reserved & processed.
13. Full mobile viewport (`390×844`) discovery → filter drawer → sticky Add-to-Bag → checkout.

---

## 5. CI Quality Gates (Every Pull Request)

1. `pnpm install --frozen-lockfile`
2. `pnpm lint` (including package boundary rules & banned unsafe patterns)
3. `pnpm typecheck` (`strict` across entire workspace)
4. `pnpm test:unit`
5. `pnpm test:integration` (with Postgres + Redis service containers)
6. `pnpm build` (all 4 apps + packages)
7. Migration safety check (blocks unapproved `DROP TABLE` / `DROP COLUMN` / `TRUNCATE`)
8. Dependency vulnerability audit (`pnpm audit --audit-level=high`)
9. Playwright smoke E2E on main/release branches & staging deploy
