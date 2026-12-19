# Aura Elite Clothing — Business Product Requirements Document (PRD)

| Field               | Value                                                     |
| :------------------ | :-------------------------------------------------------- |
| **Product Name**    | Aura Elite Clothing                                       |
| **Business Model**  | Direct-to-Consumer (D2C), single-brand fashion e-commerce |
| **Initial Market**  | India (Currency: `INR`, minor unit: paise)                |
| **Phase**           | Phase 0 — Architecture & Specification                    |
| **Document Status** | Draft for Stakeholder Review                              |

---

## 1. Executive Summary & Brand Identity

Aura Elite Clothing is a production-grade, single-brand D2C apparel platform built for the Indian market. It supports the complete customer lifecycle—editorial product discovery, size/color variant selection, seamless checkout (UPI/Cards/Netbanking/COD), automated fulfillment and tracking, returns/exchanges, and repeat purchases—alongside an operational admin dashboard and API-first backend ready for future mobile apps.

### Brand Positioning

- **Attributes:** Premium fashion, minimalism, confidence, modern luxury, sophistication, high-quality lifestyle.
- **Experience Goal:** Establish the polish and restraint of an established editorial fashion house rather than a cluttered discount marketplace or generic template.
- **Dynamic Catalog Philosophy:** Zero hardcoded categories, collections, sizes, colors, or editorial homepage blocks—all managed through the admin dashboard.

---

## 2. Requirements Classification

### 2.1 Confirmed Requirements

- Single-brand D2C fashion storefront, dedicated admin dashboard, centralized REST API, and background worker inside a single monorepo.
- Initial launch market: India, single currency (`INR`), integer paise storage.
- Fully dynamic categories, collections, attributes, variants (SKU per purchasable combination), and typed CMS sections.
- Guest and authenticated browsing/cart/checkout; cart merge on login.
- Authoritative backend pricing, coupons, inventory reservation, and payment verification.
- Razorpay online payments + configurable Cash on Delivery (COD).
- Shiprocket shipping/tracking integration (behind provider interface).
- First-class returns and exchanges (including size/color swaps and partial refunds).
- Granular RBAC for admin staff with audit logging and stronger auth (MFA) for privileged accounts.
- External vendor isolation behind provider interfaces with local mock adapters (Razorpay, Shiprocket, S3/R2 vs MinIO, Resend/SMTP vs Mailpit).

### 2.2 Working Assumptions (Reversible Defaults)

- **Single Legal Entity & Tax Registration:** One Indian business entity operating from one primary dispatch warehouse in MVP (`Warehouse` table supports expansion).
- **Pricing Display:** Tax-inclusive MRP and selling prices displayed to Indian consumers (mandatory under Legal Metrology Rules).
- **Order Cancellation Window:** Customer self-service cancellation permitted only before `PACKED` / shipment AWB generation.
- **Return/Exchange Window:** Configurable globally and overridable per category/product; default assumption is 7 days from `DELIVERED` timestamp (exact duration to be confirmed by business).
- **No Unbounded Promotion Stacking:** Default rule applies item-level sale price first, then at most one eligible coupon OR automatic cart-level promotion.
- **Notification Channel MVP:** Email via Resend (Mailpit locally) at launch; provider abstraction includes SMS/WhatsApp adapters for rapid follow-on.
- **Analytics Consent:** Essential telemetry and GA4/Meta Pixel/CAPI gated by explicit cookie/tracking consent preferences.

### 2.3 Major Unresolved Business Decisions (Resolve Before Dependent Phases)

| ID        | Decision Required                                                                                                                                                             | Blocks Phase | Default Assumption Until Confirmed                                                            |
| :-------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :-------------------------------------------------------------------------------------------- |
| **BD-01** | GST registration status, seller state code, GSTIN, HSN codes, and apparel tax slab thresholds (5% up to ₹2,500 per piece and 18% above, since 22 Sep 2025; confirm with a CA) | Phase 5–6    | Configurable slab engine; GST-inclusive invoice template with CGST/SGST vs IGST               |
| **BD-02** | Legal business name, registered address, Grievance Officer name/email/phone (E-Commerce Rules & DPDP Act)                                                                     | Phase 9–10   | Placeholder config in `StoreSetting`                                                          |
| **BD-03** | Return & exchange window (7 / 14 / 30 days), non-returnable categories (e.g. innerwear/accessories), reverse pickup fee policy                                                | Phase 8      | 7-day window from delivery; free exchange, configurable fee for refund return                 |
| **BD-04** | COD policy: enabled at launch? Max order value? COD fee? PIN code blacklist? OTP verification required?                                                                       | Phase 5–6    | Enabled, max ₹15,000, ₹99 COD fee, waived above threshold                                     |
| **BD-05** | Free shipping threshold & standard shipping rate card                                                                                                                         | Phase 5      | Free shipping above ₹1,999; flat ₹99 below                                                    |
| **BD-06** | Inventory reservation TTL during online checkout                                                                                                                              | Phase 5–6    | 15 minutes                                                                                    |
| **BD-07** | Exchange price-delta policy & whether Store Credit / Wallet refund is offered at launch                                                                                       | Phase 8      | Charge/refund delta explicitly; refund to original source (store credit deferred to Phase 11) |
| **BD-08** | Exact brand domain, support email, social handles, and initial photography asset pipeline                                                                                     | Phase 4 / 10 | Local placeholder/MinIO assets                                                                |

---

## 3. Target Users & Personas

| Persona                         | Goals                                                                                 | Key Friction Points to Solve                                             |
| :------------------------------ | :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------- |
| **New Fashion Shopper (Guest)** | Discover style, verify fit/fabric, check PIN delivery, buy fast without forced signup | Size uncertainty, slow mobile pages, forced account creation             |
| **Repeat Customer**             | Quick reorder, saved addresses, track orders, hassle-free size exchange, wishlist     | Re-entering addresses, unclear return status, losing cart across devices |
| **Store / Catalog Manager**     | Create products with size/color matrix, upload/reorder photos, curate homepage        | Repetitive SKU creation, broken live pages from incomplete drafts        |
| **Inventory / Warehouse Staff** | Receive stock, reconcile damages, pack orders, print slips/labels, restock returns    | Overselling, unrecorded adjustments, packing wrong SKU                   |
| **Order / Support Specialist**  | Resolve failed payments, track delayed Shiprocket shipments, review returns           | Missing timeline context, jumping between 5 vendor dashboards            |
| **Finance / Super Admin**       | Reconcile Razorpay settlements, COD remittances, GST invoices, credit notes, refunds  | Unallocated discounts on partial refunds, missing audit trail            |

---

## 4. Missing Business Requirements Identified During PRD Review

The original PRD is unusually comprehensive. As Principal Architect & PM, these **real-world Indian D2C fashion gaps** must be incorporated before coding:

1. **GST Invoicing & Credit Notes:** India requires FY-scoped sequential tax invoice numbers (`AEC/26-27/00001`), Place of Supply, HSN code per line item, CGST+SGST (intra-state) vs IGST (inter-state) split, taxable value breakdown, and immutable **Credit Notes** for returns/cancellations (invoices cannot be mutated or deleted after issuance).
2. **Legal Metrology & Consumer Protection Compliance (India):** Mandatory product page disclosures—Country of Origin, Manufacturer/Packer/Importer name & address, Generic Name of commodity, Net Quantity, MRP (inclusive of all taxes), Customer Care & Grievance Officer contact.
3. **DPDP Act 2023 Readiness:** Consent records for marketing/analytics, privacy notice, grievance officer info, and customer data export/deletion request workflow (anonymizing PII on completed orders while preserving statutory financial/GST records for required retention periods).
4. **SMS / WhatsApp Notification Readiness:** In India, email open rates for shipping/COD alerts are low. The `Notification` domain should define pluggable channels (`EMAIL`, `SMS`, `WHATSAPP`) even if only `EMAIL` launches in MVP.
5. **Size-Exchange Inventory Policy & Price Difference:** Clear business rules when a customer exchanges size M → L of the same style (even swap vs out-of-stock fallback) or swaps to a variant/item with a different price, including coupon proration retention.
6. **Prepaid Incentive & COD RTO Mitigation:** Configurable prepaid discount (e.g., flat ₹100 or 5% off UPI/Card) and COD risk signals (repeat RTO phone/PIN score, duplicate order check, optional OTP verification) to control COD Return-to-Origin losses.
7. **COD Remittance Reconciliation:** Tracking when the courier (Shiprocket) actually remits collected COD cash to the bank account—separate from order delivery status.
8. **Product Compliance & Draft Readiness Gate:** Enforce completeness rules before publishing a product (at least 1 active variant with price/SKU/weight, 1 image, category, HSN/country-of-origin metadata when required).
9. **Abandoned Checkout vs Abandoned Cart:** Separate cart persistence reminders from incomplete `PENDING_PAYMENT` order recovery links (1-click retry payment before reservation expires).
10. **Manual Stock Allocation / VIP & Exchange Holds:** Ability for admins to quarantine/damage-hold returned stock pending QC without putting it straight back into sellable inventory.
11. **Back-in-Stock Notifications (Low-cost high-value capture):** Waitlist capture on sold-out size variants (UI optional in MVP or Phase 9, DB/event ready).
12. **Customer Review Moderation & Verified Purchase Flag:** Only flag reviews as verified when tied to a `DELIVERED` `OrderItem`; require moderation approval before publishing.

---

## 5. Business KPIs & Measurement Definitions

| KPI                                                       | Formula / Definition                                                                                        | Data Source                                     |
| :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :---------------------------------------------- |
| **GMV (Gross Merchandise Value)**                         | Sum of `order_item.total_after_discount + tax` for non-cancelled orders (pre-returns)                       | `orders`, `order_items`                         |
| **Gross / Total Revenue**                                 | GMV + shipping + COD fees (collected / confirmed)                                                           | `orders`, `payments`                            |
| **Net Revenue**                                           | Total Revenue − Discounts − Refunds − Taxes (where applicable) − Cancelled/RTO                              | `orders`, `refunds`                             |
| **Gross Profit**                                          | Net Revenue (ex-GST) − Cost of Goods Sold (captured from `variant.cost_price_paise` snapshot at order time) | `order_items`                                   |
| **AOV (Average Order Value)**                             | Total Confirmed Order Revenue / Number of Confirmed Orders                                                  | `orders`                                        |
| **Conversion Rate**                                       | Confirmed Orders / Total Sessions (with `view_item` or overall sessions)                                    | GA4 + `orders`                                  |
| **Cart Abandonment Rate**                                 | `1 - (Confirmed Checkouts / Carts Created or begin_checkout)`                                               | Analytics + `carts`                             |
| **Repeat Purchase Rate**                                  | Customers with ≥2 non-cancelled orders / Total paying customers (in cohort)                                 | `orders`                                        |
| **Return & Exchange Rate**                                | Units returned or exchanged / Units delivered                                                               | `return_items`, `exchange_items`, `order_items` |
| **COD RTO Rate**                                          | COD orders ending in `RTO` / Total shipped COD orders                                                       | `orders`, `shipments`                           |
| **Inventory Turnover**                                    | COGS / Average Inventory Value over period                                                                  | `inventory_movements`, `order_items`            |
| **Best-Selling Products / Category & Collection Revenue** | Aggregated units & net revenue grouped by product/category/collection                                       | `order_items` + snapshot/joins                  |
| **CAC (Customer Acquisition Cost)**                       | External marketing spend / New acquiring customers (future ad-platform import)                              | Manual input / marketing integration            |

---

## 6. MVP vs. Post-MVP Scope

### MVP (Launch Scope — Phases 0–10)

- Customer Storefront: Homepage (typed CMS), PLP with URL-synced filters & sorting, PDP with variant selector/zoom/size guide/PIN check/reviews, Search (Postgres FTS + trigram), Wishlist, Guest & Auth Cart + Merge, Guest & Auth Checkout, Razorpay online + COD, Order Tracking, Account portal, Returns & Exchanges self-service, SEO + Legal/Policy pages.
- Admin Dashboard: Dashboard KPIs & operational alerts, Products/Variants/SKUs/CSV import-export, Categories/Collections/Attributes/Size Guides, Single-warehouse Inventory + Movement Ledger + QC holds, Orders/State Machine/Invoices/Packing Slips/Refunds, Shiprocket Shipments/Tracking + manual fallback, Returns & Exchanges workflow, Coupons & simple Promotions, Reviews moderation, Homepage CMS & Banners, Store Settings, Staff RBAC & Audit Logs.
- Platform: Modular monolith API + BullMQ Worker, PostgreSQL + Redis + S3/R2 (MinIO local) + Resend (Mailpit local), Transactional Outbox, Pino logging, Sentry, CI/CD, Docker, Backups.

### Deferred / Future Scope (Phase 11 — Do Not Build Prematurely)

- Native iOS / Android apps (API already reusable).
- AI styling/outfit recommendations, AI size advisor, virtual try-on, visual image search.
- Loyalty points ledger, tiers, referral programs, gift cards, and store credit wallet.
- Multi-warehouse split fulfillment & automated carrier bidding optimization.
- WhatsApp conversational commerce / catalog sync.
- International shipping, multi-currency, multi-language, and physical retail POS integration.
- Dedicated search cluster (Meilisearch/OpenSearch) unless Postgres FTS/trigram shows measurable limits.
