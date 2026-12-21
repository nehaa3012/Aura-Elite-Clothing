# Aura Elite Clothing — UI/UX Design System Guidelines

> **Companion Specs (Experience Engineering Track):** See [CREATIVE_DIRECTION.md](CREATIVE_DIRECTION.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [MOTION_SYSTEM.md](MOTION_SYSTEM.md), [THREE_D_ARCHITECTURE.md](THREE_D_ARCHITECTURE.md), and [PERFORMANCE_BUDGET.md](PERFORMANCE_BUDGET.md) for extended tokens, motion library ownership (ADR-014), 3D/360° progressive rendering, and visual budgets.

## 1. Visual Direction

Two intentionally distinct interfaces sharing one token system (`packages/ui`):

- **Customer Storefront:** Quiet luxury, editorial fashion magazine energy—generous whitespace, sharp photography, restrained hairline dividers, minimal chrome, zero visual clutter.
- **Admin Dashboard:** High-density operational clarity—scannable data tables, clear status badges, keyboard-friendly workflows, fast inline filters, zero decorative fluff.

---

## 2. Color Tokens (Tailwind v4 `@theme`)

| Token                  | Hex       | Usage                                                                                                                                     |
| :--------------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `--color-obsidian`     | `#111111` | Primary brand ink, primary buttons, footer background, active indicators                                                                  |
| `--color-ivory`        | `#F7F5F0` | Warm editorial canvas, subtle section alternates, image frame backdrop                                                                    |
| `--color-pure-white`   | `#FFFFFF` | Primary storefront surface, cards, drawers, admin panels                                                                                  |
| `--color-charcoal`     | `#252525` | Secondary dark surface, hover state on obsidian buttons, body headings                                                                    |
| `--color-muted-gold`   | `#B69A68` | **Subtle accent only** — micro-borders, active luxury tag, editorial highlight                                                            |
| `--color-neutral-gray` | `#6B6B6B` | Secondary metadata/helper text _(darkened slightly from `#777777` where needed to guarantee WCAG 2.2 AA `≥ 4.5:1` contrast on `#F7F5F0`)_ |
| `--color-hairline`     | `#E5E2DC` | Ultra-light 1px structural borders                                                                                                        |
| `--color-success`      | `#1F5E3B` | In-stock / Delivered / Paid states                                                                                                        |
| `--color-warning`      | `#8F5A0A` | Low-stock / Pending / Under Review                                                                                                        |
| `--color-danger`       | `#991B1B` | Validation errors, Failed payment, Out-of-stock, Destructive actions                                                                      |

> **Accessibility Note:** Never use `#B69A68` (Muted Gold) as small body text on white/ivory surfaces—it fails WCAG contrast. Reserve gold for rules, icons on dark obsidian, or decorative accents paired with high-contrast text.

---

## 3. Typography

Loaded via `next/font/google` (self-hosted at build time, `display: swap`, zero layout shift):

- **Editorial Display (`--font-serif`):** `Cormorant Garamond` (weights 400, 500, 600) — hero headlines, campaign titles, brand story headings.
- **UI & Body (`--font-sans`):** `Manrope` (weights 400, 500, 600, 700) — navigation, product cards, prices, buttons, forms, filters, tables, admin UI.
- **Tabular Numbers:** Always apply `font-variant-numeric: tabular-nums` to prices (`₹2,499`), quantities, SKUs, and admin KPI figures.

| Role                | Font     | Size (Desktop / Mobile)           | Tracking        |
| :------------------ | :------- | :-------------------------------- | :-------------- |
| Hero Display        | Serif    | `56px / 36px`                     | `-0.02em`       |
| Section Heading     | Serif    | `32px / 24px`                     | `-0.01em`       |
| Product Title (PDP) | Sans 500 | `24px / 20px`                     | `0`             |
| Card Title          | Sans 400 | `14px`                            | `0.01em`        |
| Micro Label / Nav   | Sans 500 | `11px–12px` uppercase             | `0.08em–0.12em` |
| Body Copy           | Sans 400 | `15px / 14px` (line-height `1.6`) | `0`             |

---

## 4. Layout, Spacing & Geometry

- **Grid:** 12-column responsive container (`max-w-[1440px]`, fluid gutters `px-4 md:px-8 lg:px-12`).
- **Product Card Aspect Ratio:** Consistent **`3:4` (`aspect-[3/4]`)** across PLP, carousels, search, and wishlist to avoid CLS and maintain gallery rhythm.
- **Border Radius:** Minimal & architectural—`0px` (`rounded-none`) on imagery, cards, and editorial buttons; `2px–4px` on form inputs/admin badges; `rounded-full` solely for color swatches and icon indicator dots.
- **Elevation:** Flat hierarchy using `#E5E2DC` hairlines rather than drop shadows. Reserve subtle shadows only for floating drawers/modals/sticky ATC bars.

---

## 5. Motion & Interaction Principles

- Layered motion architecture governed by **ADR-014** (`docs/MOTION_SYSTEM.md`): CSS transitions for micro-hovers, **Motion (`motion/react`)** wrapped in `<MotionConfig reducedMotion="user">` for React drawers/modals/transitions, **GSAP + ScrollTrigger** (`@gsap/react`) for scroll-scrubbed timelines and Flip fly-to-cart, optional desktop-only **Lenis**, and **R3F `useFrame`** for 3D motion.
- Subtle, weighted editorial easing (`[0.22, 1, 0.36, 1]`, durations `200ms–450ms`).
- Purposeful only: hero reveal, slide-over cart/filter drawers, image crossfade on color-swatch switch, accordion expand/collapse. Avoid parallax spam, bouncing buttons, or scroll-jacking that fights native touch/wheel physics.

---

## 6. Storefront UX Standards

- **Header:** Single slim announcement bar + sticky minimal header (`New`, `Men`, `Women`, `Collections`, `Sale` — dynamically populated from admin) + Search trigger, Account, Wishlist, Bag with item count.
- **Product Listing (PLP):** Clean 2-column mobile / 3–4 column desktop grid. Every card shows hover secondary image, color swatch dots, title, price/MRP (muted strikethrough), quick-add size selector on hover/tap. All filters sync bidirectionally with URL query params.
- **Product Detail (PDP):** Vertical stacked gallery on desktop (2-col grid or scroll gallery + sticky right info column); swipeable carousel on mobile. Clearly display Fabric/GSM, Fit, Model measurements, Wash care, Size Guide modal, PIN code delivery check, and mandatory Legal Metrology disclosures (Country of origin, Manufacturer, Net qty). Sticky bottom Add-to-Bag bar on mobile.
- **Cart & Checkout:** Slide-over Cart Drawer with free-shipping progress bar (`₹X away from free shipping`), quick qty steppers, inline coupon input, and explicit stock/price-change alerts. Single-page stepped Checkout with guest-first flow, UPI-prominent payment selection, and clear failure recovery (retry without losing cart).
- **Mandatory States:** Every screen & async widget implements tailored **Loading** (dimension-matched skeletons, no jitter), **Empty** (editorial copy + single clear CTA), **Error** (actionable retry + request ID for support), and **Success** feedback states.

---

## 7. Anti-Patterns to Avoid

- Neon gradients, pervasive glassmorphism, oversized pill buttons, drop-shadow soup.
- Cluttered stacked badges (`HOT`, `TRENDING`, `BESTSELLER`, `-40%` all on one image — max **1** understated badge).
- Auto-playing loud videos or intrusive popup modals immediately on first page load.
- Generic AI copy ("Elevate your wardrobe with timeless elegance" cliché spam).

---

## 8. Accessibility (WCAG 2.2 AA)

- Minimum contrast `4.5:1` (text), `3:1` (large text & UI controls).
- Visible `:focus-visible` outlines (`2px solid #111111`, `offset-2`) on all interactive controls.
- Full keyboard operability for navigation menus, drawers, size selectors, color swatches (with `aria-label` names), modals (focus trap + `Esc` close), and checkout forms.
- Semantic HTML landmarks, descriptive `alt` text (managed per image in admin), `aria-live="polite"` for cart updates and form errors.
- Minimum `44×44px` touch targets on mobile.
