# Aura Elite Clothing — System Architecture

This document defines the modular monolith architecture, package boundaries, core request/event flows, background processing topology, and deployment architecture for Aura Elite Clothing.

---

## 1. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        WebCust["Customer Browser / Mobile Web"]
        WebAdmin["Admin Browser"]
        MobApp["Future iOS / Android Apps"]
    end

    subgraph Edge["Edge Layer"]
        CDN["CDN / WAF (Cloudflare)"]
        Proxy["Reverse Proxy (Nginx / LB)"]
    end

    subgraph Apps["Independently Deployable Apps"]
        Storefront["apps/storefront (Next.js 16 :3000)"]
        Admin["apps/admin (Next.js 16 :3001)"]
        API["apps/api (Express 5 REST API :4000)"]
        Worker["apps/worker (BullMQ + Outbox Relay)"]
    end

    subgraph Data["Data & State"]
        PG["PostgreSQL 17/18 (Primary SoT)"]
        Redis["Redis (Cache + BullMQ Queues)"]
        Obj["S3 / Cloudflare R2 / MinIO"]
    end

    subgraph External["External Providers (Behind Interfaces)"]
        RZP["Razorpay"]
        SR["Shiprocket"]
        Mail["Resend / SMTP (Mailpit)"]
        Obs["Sentry / GA4 / Meta CAPI"]
    end

    WebCust --> CDN
    WebAdmin --> CDN
    MobApp --> CDN
    CDN --> Proxy
    Proxy --> Storefront
    Proxy --> Admin
    Proxy --> API

    Storefront -->|"Public RSC + Private API calls"| API
    Admin -->|"Authenticated REST"| API
    API --> PG
    API --> Redis
    API -->|"Presigned URLs"| Obj
    API -->|"Sync Payment / Serviceability"| RZP
    API -->|"Serviceability / Rates"| SR
    API --> Obs

    Worker -->|"Outbox poll (SKIP LOCKED)"| PG
    Worker --> Redis
    Worker --> Obj
    Worker --> RZP
    Worker --> SR
    Worker --> Mail
    Worker --> Obs
```

---

## 2. Package Dependency Boundaries (Enforced via ESLint + TypeScript Project Refs)

```text
apps/storefront  ──► packages/ui, packages/api-client, packages/contracts, packages/utils, packages/config
apps/admin       ──► packages/ui, packages/api-client, packages/contracts, packages/utils, packages/config
apps/api         ──► packages/db, packages/domain, packages/contracts, packages/logger, packages/queue, packages/utils, packages/config
apps/worker      ──► packages/db, packages/domain, packages/contracts, packages/logger, packages/queue, packages/email-templates, packages/utils, packages/config
```

**Hard Boundary Rules:**

1. `apps/storefront` and `apps/admin` must **never** import `packages/db`, `packages/queue`, `apps/api`, `apps/worker`, or server-only secrets.
2. `packages/domain` contains pure business rules (pricing, GST, inventory math, state machines, coupon eligibility, refund proration) with **zero** imports from Express, Prisma, Redis, or external vendor SDKs.
3. Controllers inside `apps/api/src/modules/*` never access Prisma directly—they follow: `Route → Middleware → Controller → Service → Repository → Prisma`.
4. Cross-module database writes occur only via the owning module's exported service interface or a domain event emitted to `outbox_events`.
5. No circular dependencies across `packages/*` or `apps/api/src/modules/*`.

---

## 3. Authentication Flow (Better Auth — Separate Customer & Staff Instances)

Customer and Admin authentication run as **two isolated Better Auth `1.7.31` instances** inside `apps/api`, with separate database tables, cookie prefixes (`aec_cust` vs `aec_admin`), secrets (`CUSTOMER_AUTH_SECRET` vs versioned `STAFF_AUTH_SECRET`), lifetimes, and origins (ADR-011, ADR-012). Session tokens are stored unhashed in PostgreSQL and protected by HMAC-signed host-only `HttpOnly` cookies.

Auth emails are written as AES-256-GCM encrypted `outbox_events` rows (`OUTBOX_ENCRYPTION_KEY`, bound to `eventId` via AAD) and delivered **at least once** by `apps/worker` (`FOR UPDATE SKIP LOCKED`, cleared payload after `PUBLISHED` or `FAILED`). Resend deduplicates by `Idempotency-Key`; SMTP can send twice if the worker crashes after sending and before committing `PUBLISHED`.

```mermaid
sequenceDiagram
    participant C as Client (Storefront / Admin)
    participant A as API (Better Auth + Middleware)
    participant D as PostgreSQL (users / staff_* / outbox_events)
    participant R as Redis (Rate Limit / TOTP Guard)

    C->>A: POST /api/v1/auth/sign-in/email or /api/v1/admin/auth/sign-in/email (Origin hdr)
    A->>R: Check IP + email rate limit
    R-->>A: Allowed
    A->>D: Find user by normalized email
    D-->>A: User + passwordHash + roles
    A->>A: Verify password (Argon2id, constant-time dummy if missing)
    alt Staff login with MFA enabled
        A-->>C: 200 MFA_REQUIRED (short-lived challenge token)
        C->>A: POST /api/v1/admin/auth/mfa/verify (challenge, TOTP or recovery code)
        A->>A: Verify TOTP + replay guard, or consume recovery code
    end
    A->>A: Generate random token (256-bit) + SHA-256 hash
    A->>D: INSERT session (tokenHash, userId, scope, expiresAt, meta)
    A-->>C: Set-Cookie (HttpOnly, Secure, SameSite=Lax customer / Strict admin) + User DTO
    Note over C,A: Subsequent authenticated request
    C->>A: GET /api/v1/orders (Cookie)
    A->>D: Lookup session by SHA-256(cookie), check revokedAt & expiresAt
    A->>A: Enforce RBAC permission & resource ownership
    A-->>C: 200 Authorized JSON
```

---

## 4. Product Publishing Flow (With Completeness Gate & Cache Revalidation)

```mermaid
flowchart LR
    A["Admin creates Draft Product"] --> B["Add Attributes, Color/Size Variants & Unique SKUs"]
    B --> C["Upload Images via Presigned S3/R2 URL"]
    C --> D["Worker validates MIME/magic-bytes & dimensions"]
    D --> E["Admin sets Pricing, MRP, Cost, HSN, Origin & Category"]
    E --> F["Admin clicks Preview (signed draft preview token)"]
    F --> G{"Admin clicks Publish"}
    G --> H{"Completeness Gate passes?"}
    H -->|"No (missing img/SKU/price/cat)"| I["422 Validation Errors returned"]
    H -->|"Yes"| J["TX: status = ACTIVE, publishedAt = now, insert OutboxEvent"]
    J --> K["Outbox Relay -> BullMQ"]
    K --> L["Invalidate Redis catalog cache + signed POST to Storefront /api/revalidate"]
    L --> M["Product live on Storefront + Sitemap updated"]
```

---

## 5. Cart & Checkout Flow

```mermaid
sequenceDiagram
    participant U as Customer
    participant S as Storefront
    participant A as API (Cart/Checkout)
    participant P as Domain Pricing Engine
    participant DB as PostgreSQL

    U->>S: View Cart / Apply Coupon / Select Address
    S->>A: POST /api/v1/checkout/quote
    A->>DB: Load cart items, variant prices, inventory, coupon, store settings
    A->>P: Calculate MRP, discounts, GST split, shipping, COD fee (paise)
    P-->>A: Authoritative Quote + quoteHash
    A-->>S: Display authoritative totals

    U->>S: Click Place Order (with Idempotency-Key)
    S->>A: POST /api/v1/checkout/orders (quoteHash, address, paymentMethod)
    A->>DB: Check IdempotencyKey (return cached response if retry)
    A->>DB: BEGIN TX
    A->>DB: Re-read & validate variants, prices, coupon limit
    A->>DB: Compare quoteHash (409 PRICE_CHANGED if drifted)
    A->>DB: Lock inventory rows (sorted by variantId) & reserve stock
    A->>DB: Redeem coupon atomically (if applied)
    A->>DB: Create Order (PENDING_PAYMENT), OrderItems (snapshots), InventoryReservation
    A->>DB: Save OutboxEvent + IdempotencyKey response
    A->>DB: COMMIT TX
    Note over A: External provider call happens OUTSIDE DB TX
    alt Online Payment (Razorpay)
        A-->>S: 201 Order created -> proceed to POST /payments/initiate
    else COD (Accepted)
        A->>DB: TX: confirm Order (CONFIRMED), commit reservation, OutboxEvent
        A-->>S: 201 Order confirmed
    end
```

---

## 6. Inventory Reservation & Concurrency Control Flow

**Core Invariant (enforced at DB level):**
`on_hand_sellable >= 0`, `reserved >= 0`, `on_hand_sellable >= reserved`, `damaged >= 0`.
`available = on_hand_sellable - reserved`.

```mermaid
flowchart TD
    Start["Checkout begins for SKUs"] --> Sort["Sort variantIds lexicographically (deadlock prevention)"]
    Sort --> Tx["BEGIN PostgreSQL Transaction"]
    Tx --> Update["Atomic UPDATE inventory_levels SET reserved = reserved + qty WHERE variant_id = X AND on_hand_sellable - reserved >= qty"]
    Update --> Check{"Rows affected == 1 for every SKU?"}
    Check -->|"No"| Rollback["ROLLBACK TX -> 409 INSUFFICIENT_STOCK"]
    Check -->|"Yes"| Reserve["INSERT inventory_reservations (ACTIVE, expiresAt = now + 15m)"]
    Reserve --> Move["INSERT inventory_movements (RESERVE, delta = qty)"]
    Move --> Commit["COMMIT TX"]

    Commit --> Outcome{"Payment Outcome?"}
    Outcome -->|"Captured / COD Accepted"| CommitAlloc["TX: reservation=COMMITTED, order=CONFIRMED"]
    CommitAlloc --> Ship["On Shipment: on_hand_sellable -= qty, reserved -= qty, movement=SHIP"]
    Outcome -->|"Failed / Cancelled"| Release["TX: reservation=RELEASED, reserved -= qty, movement=RELEASE"]
    Outcome -->|"TTL Expired (Worker)"| Expire["TX: mark EXPIRED, reserved -= qty, cancel PENDING_PAYMENT order"]
```

---

## 7. Payment & Webhook Sequence (Razorpay)

Never trust frontend callbacks alone. Database transactions are **never** held open while calling Razorpay HTTP APIs.

```mermaid
sequenceDiagram
    participant U as Customer / Razorpay JS
    participant A as API (Payments/Webhooks)
    participant R as Razorpay API
    participant DB as PostgreSQL
    participant W as Worker

    U->>A: POST /api/v1/payments/initiate (orderId, Idempotency-Key)
    A->>DB: Verify ownership, PENDING_PAYMENT, active reservation
    A->>R: Create Razorpay Order (amountPaise, receipt=orderNumber)
    R-->>A: razorpayOrderId
    A->>DB: Insert PaymentAttempt (CREATED, razorpayOrderId)
    A-->>U: Checkout params (keyId, razorpayOrderId, amount)

    U->>R: Customer completes UPI / Card payment
    par Browser Verification
        R-->>U: payment_id, order_id, signature
        U->>A: POST /api/v1/payments/verify
        A->>A: Verify HMAC-SHA256 signature
        A->>R: Fetch authoritative payment status
        A->>DB: Idempotent TX: Payment=CAPTURED, Order=CONFIRMED, OutboxEvent
    and Async Webhook Delivery
        R->>A: POST /api/v1/webhooks/razorpay (raw body + x-razorpay-signature)
        A->>A: Verify webhook HMAC on raw Buffer
        A->>DB: TX: INSERT webhook_events UNIQUE(provider, event_id)
        alt Duplicate event
            DB-->>A: Unique violation -> 200 OK (already processed)
        else New event
            A->>DB: Check order reservation state
            alt Reservation still ACTIVE / order CONFIRMED
                A->>DB: Idempotent converge Payment=CAPTURED, Order=CONFIRMED, OutboxEvent
            else Reservation EXPIRED before payment captured
                A->>DB: Flag LATE_PAYMENT_CONFLICT + OutboxEvent (reconcile/re-allocate or auto-refund)
            end
            A-->>R: 200 OK
        end
    end
    DB-->>W: Outbox Relay dispatches email + shipment prep jobs
```

---

## 8. Shipping & Fulfillment Workflow (Shiprocket)

```mermaid
flowchart TD
    A["Order CONFIRMED"] --> B["Admin packs items & prints invoice + packing slip"]
    B --> C["TX: Fulfillment = PACKED, emit shipment.create OutboxEvent"]
    C --> D["Worker picks up shipment-creation job"]
    D --> E{"Shipment already has providerShipmentId?"}
    E -->|"Yes"| F["No-op (idempotent)"]
    E -->|"No"| G["Call Shiprocket: Create Order + Assign Courier / AWB"]
    G --> H{"Provider available?"}
    H -->|"Timeout / 5xx"| I["Retry w/ exponential backoff; alert after max attempts"]
    I --> J["Manual Fulfillment fallback option in Admin"]
    H -->|"Success"| K["Save providerShipmentId, AWB, courier, label URL"]
    K --> L["Schedule Pickup -> TX: Fulfillment = SHIPPED, deduct on_hand & reserved"]
    L --> M["Webhooks + scheduled tracking sync poll"]
    M --> N["OUT_FOR_DELIVERY -> DELIVERED or RTO"]
    N -->|"DELIVERED"| O["Start Return Window timer + Notify Customer"]
    N -->|"RTO"| P["Flag RTO -> Receive at Warehouse -> QC -> Restock or Damage"]
```

---

## 9. Return & Exchange Workflow

```mermaid
flowchart TD
    A["Customer opens delivered order (within return window)"] --> B["Select item, qty, reason, photos & action (Return / Exchange)"]
    B --> C{"Validate eligible qty (delivered - already returned/exchanged)"}
    C -->|"Exceeds"| D["422 INVALID_RETURN_QTY"]
    C -->|"Valid"| E["Create ReturnRequest or ExchangeRequest (REQUESTED)"]
    E --> F["Admin reviews photos & policy"]
    F -->|"Reject"| G["Status = REJECTED + email reason"]
    F -->|"Approve"| H{"Is Exchange?"}
    H -->|"Yes"| I["Reserve replacement SKU (policy: AT_APPROVAL)"]
    I --> J["Record priceDeltaPaise (collect or refund later)"]
    H -->|"No"| K["Schedule reverse pickup via Shiprocket"]
    J --> K
    K --> L["IN_TRANSIT -> RECEIVED -> QUALITY_CHECK"]
    L --> M{"QC Result"}
    M -->|"Sellable"| N["Restock +qty (InventoryMovement: RETURN_RESTOCK)"]
    M -->|"Damaged"| O["Move to damaged stock (InventoryMovement: RETURN_DAMAGED)"]
    M -->|"Failed (worn/no tags)"| P["REJECTED (return-to-customer)"]
    N --> Q{"Action Type"}
    O --> Q
    Q -->|"Return"| R["Admin approves refund -> Refund TX -> Credit Note -> Razorpay Refund API"]
    Q -->|"Exchange"| S["Dispatch replacement order/shipment + settle priceDelta"]
    R --> T["Status = COMPLETED"]
    S --> T
```

---

## 10. Background Job Processing & Transactional Outbox

All async side effects use **at-least-once delivery with idempotent consumers**.

```mermaid
flowchart LR
    Svc["API Service TX"] -->|"Same DB commit"| Outbox[("outbox_events (PENDING)")]
    Outbox -->|"FOR UPDATE SKIP LOCKED (1s poll)"| Relay["Outbox Relay (apps/worker)"]
    Relay -->|"Enqueue with jobId = outboxEvent.id"| Bull["BullMQ Queues (Redis)"]
    Bull --> P1["email.processor"]
    Bull --> P2["inventory.processor (expiry)"]
    Bull --> P3["payment.processor (reconcile/refund)"]
    Bull --> P4["shipment.processor (Shiprocket/track)"]
    Bull --> P5["media.processor (validate/metadata)"]
    Bull --> P6["cart-reminder.processor"]
    Bull --> P7["analytics.processor (Meta CAPI/GA4)"]
    P1 & P2 & P3 & P4 & P5 & P6 & P7 -->|"On max retries"| DLQ["Failed Job Audit / Alert + Manual Replay"]
```

### Queue Policies Summary

| Queue                          | Trigger                  | Retries / Backoff     | Concurrency         | Idempotency Key                                |
| :----------------------------- | :----------------------- | :-------------------- | :------------------ | :--------------------------------------------- |
| `email`                        | Outbox                   | 5 / exp 10s           | 10                  | `outboxEventId` + `notificationId`             |
| `notifications`                | Outbox                   | 5 / exp 10s           | 10                  | `notificationId`                               |
| `inventory-reservation-expiry` | Cron (every 1m)          | 3 / exp 5s            | 1 (singleton)       | `reservationId` status guard                   |
| `payment-reconciliation`       | Cron (every 5m) + Outbox | 5 / exp 30s           | 3                   | `paymentAttemptId` + provider ID               |
| `shipment-creation`            | Outbox                   | 6 / exp 30s           | 5                   | `shipmentId` (`providerShipmentId` null check) |
| `shipment-tracking`            | Cron (every 2h)          | 3 / exp 60s           | 5                   | `(shipmentId, providerEventTime, status)`      |
| `refund-reconciliation`        | Outbox + Cron (15m)      | 5 / exp 60s           | 3                   | `refundId` (`providerRefundId`)                |
| `image-processing`             | Presigned confirm        | 3 / exp 10s           | 3                   | `mediaAssetId` + checksum                      |
| `cart-abandonment`             | Cron (every 30m)         | 3 / exp 60s           | 3                   | `(cartId, reminderStage)`                      |
| `analytics`                    | Outbox                   | 4 / exp 15s           | 10                  | `eventId` (deduped in Meta CAPI)               |
| `outbox-relay`                 | Interval loop (1s)       | Internal retry + lock | 1–N (`SKIP LOCKED`) | `jobId = outboxEvent.id`                       |

---

## 11. Deployment Architecture

```mermaid
flowchart TB
    Users["Customers & Staff (India)"] --> CF["Cloudflare (DNS, TLS, WAF, CDN, R2)"]
    CF --> LB["Reverse Proxy / Nginx (TLS termination, routing, rate limit)"]

    subgraph PrivateNet["Private VPC / Docker Network"]
        SF["storefront container (Next.js :3000)"]
        AD["admin container (Next.js :3001)"]
        AP["api container(s) (Express 5 :4000)"]
        WK["worker container(s) (BullMQ + Outbox)"]
        PG["Managed PostgreSQL (private, PITR backups)"]
        RD["Managed Redis (private, noeviction + AOF)"]
    end

    LB --> SF
    LB --> AD
    LB --> AP
    AP --> PG
    AP --> RD
    WK --> PG
    WK --> RD
    AP --> CF
    WK --> CF
```

### Environments

- **Local:** Docker Compose (`postgres:5432`, `redis:6379`, `minio:9000/9001`, `mailpit:1025/8025`) + mock payment/shipping adapters.
- **Staging:** Isolated DB, Redis, R2 bucket, Razorpay Test Mode, Shiprocket staging/mock, Mailpit or sandbox Resend, gated behind basic auth or IP allowlist.
- **Production:** Private VPC database & Redis (never exposed publicly), automated pre-deploy migrations (non-destructive), health-check rolling deploys, approval gate in GitHub Actions, automated daily backups + monthly restore drill.
