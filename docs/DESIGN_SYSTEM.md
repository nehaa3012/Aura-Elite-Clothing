# Aura Elite Clothing — Design System Specification

> **Status:** Active Specification (Phase E0 — Extends `docs/UI_UX_GUIDELINES.md` and `packages/ui/src/styles/theme.css`)  
> **Single Source of Truth for Tokens:** `packages/ui/src/styles/theme.css` (Tailwind v4 `@theme`).  
> **Dual Surface Rule:** Storefront (`apps/storefront`) expresses quiet editorial luxury; Admin (`apps/admin`) expresses high-density operational precision. Both share the same core color/type/accessibility foundation.

---

## 1. Current Baseline vs. Proposed Extensions

Already implemented in the repository today:

- `packages/ui/src/styles/theme.css`: `--color-obsidian`, `--color-ivory`, `--color-pure-white`, `--color-charcoal`, `--color-muted-gold`, `--color-neutral-gray`, `--color-hairline`, `--color-success`, `--color-warning`, `--color-danger`, `--font-serif`, `--font-sans`, `--ease-editorial`.
- `apps/storefront/src/app/layout.tsx`: `Cormorant Garamond` (400, 500, 600) and `Manrope` (400, 500, 600, 700) self-hosted via `next/font/google` with `display: swap`.
- `packages/ui/src/`: `Button`, `TextField`, `FormMessage`, `cn`.

The tokens below extend that baseline **additively** (zero breaking renames) in Phase E2.

---

## 2. Color System & Contrast Governance

### Brand & Surface Tokens

| Token                           | Hex       | Role                       | Storefront Usage                                                                  |
| :------------------------------ | :-------- | :------------------------- | :-------------------------------------------------------------------------------- |
| `--color-obsidian`              | `#111111` | Core ink & primary CTA     | Headings, primary buttons, footer, focus rings                                    |
| `--color-charcoal`              | `#252525` | Secondary dark surface     | Button hover, dark editorial bands, active states                                 |
| `--color-pure-white`            | `#FFFFFF` | Primary surface            | Main canvas, drawers, checkout forms, admin tables                                |
| `--color-ivory`                 | `#F7F5F0` | Warm architectural canvas  | Hero backdrops, alternating editorial sections, image frames                      |
| `--color-stone` _(new)_         | `#ECE8E0` | Subtle neutral stage       | 3D rack/viewer backdrop plinth, skeleton shimmer base                             |
| `--color-espresso` _(new)_      | `#1A1715` | Warm dark campaign surface | Dark capsule drops, Lookbook footer accent                                        |
| `--color-muted-gold`            | `#B69A68` | Hardware & micro-accent    | Hairline accent rules, rack brass highlight, icons on dark                        |
| `--color-neutral-gray`          | `#6B6B6B` | Muted metadata             | Captions, MRP strikethrough, helper labels (AA-verified on `#FFFFFF` & `#F7F5F0`) |
| `--color-hairline`              | `#E5E2DC` | Structural divider         | 1px grid rules, drawer dividers, card borders                                     |
| `--color-hairline-dark` _(new)_ | `#33302C` | Dark-surface divider       | Footer rules, dark-mode campaign dividers                                         |

### Semantic Tokens

| Token             | Hex       | Meaning                                                            |
| :---------------- | :-------- | :----------------------------------------------------------------- |
| `--color-success` | `#1F5E3B` | In stock, verified, paid, delivered                                |
| `--color-warning` | `#8F5A0A` | Low stock, pending review, hold expiring                           |
| `--color-danger`  | `#991B1B` | Validation error, failed payment, out of stock, destructive action |

### Verified Accessibility Contrast Rules (WCAG 2.2 AA)

- Body text (`< 18px`): minimum **`4.5:1`** contrast ratio.
- Large display text (`≥ 18px` bold or `≥ 24px` regular) and UI controls: minimum **`3:1`**.
- **Hard Rule:** Never render `#B69A68` (Muted Gold) as body/micro text on `#FFFFFF` or `#F7F5F0`. Use `#111111` or `#6B6B6B` for text; reserve gold for `≥ 1px` rules, rack hardware shading, and icons/labels on `#111111`/`#1A1715`.
- **Stage Lighting Token:** 3D viewer canvases match `--color-ivory` (`#F7F5F0`) or `--color-stone` (`#ECE8E0`) so canvas mount transitions are seamless with **zero white flash**.

---

## 3. Typography Scale (Fluid Editorial Precision)

Always apply `font-variant-numeric: tabular-nums` to prices (`₹4,990`), SKUs, quantities, countdown timers, and admin KPI figures.

| Role                   | Font Family    | Fluid CSS Size                   | Weight | Line Height |  Tracking  |
| :--------------------- | :------------- | :------------------------------- | :----: | :---------: | :--------: |
| **Campaign Hero**      | `--font-serif` | `clamp(2.5rem, 6vw, 4.75rem)`    |  400   |   `1.02`    | `-0.025em` |
| **Editorial Chapter**  | `--font-serif` | `clamp(1.875rem, 4vw, 3rem)`     |  400   |   `1.08`    | `-0.015em` |
| **Section Heading**    | `--font-serif` | `clamp(1.5rem, 2.5vw, 2.125rem)` |  500   |   `1.15`    | `-0.01em`  |
| **PDP Product Title**  | `--font-sans`  | `clamp(1.25rem, 1.8vw, 1.5rem)`  |  500   |   `1.25`    |   `0em`    |
| **Price (PDP)**        | `--font-sans`  | `1.125rem` (`tabular-nums`)      |  500   |    `1.2`    |  `0.01em`  |
| **Body Copy**          | `--font-sans`  | `0.9375rem` / mobile `0.875rem`  |  400   |    `1.6`    |   `0em`    |
| **Product Card Title** | `--font-sans`  | `0.875rem`                       |  400   |    `1.4`    |  `0.01em`  |
| **Nav / Micro Label**  | `--font-sans`  | `0.6875rem`–`0.75rem` uppercase  |  500   |    `1.2`    |  `0.10em`  |
| **Admin Table Cell**   | `--font-sans`  | `0.8125rem` (`tabular-nums`)     |  400   |    `1.4`    |   `0em`    |

**Optional Serif Italic Accent:** Load `Cormorant Garamond` `style: ["normal", "italic"]` in Phase E2 strictly for editorial accents (collection subtitles, campaign quotes) — verify font payload stays `< 90 KB` WOFF2 subsetted Latin.

---

## 4. Layout, Grid, Geometry & Layer Stack

- **Grid System:** 12-column responsive container, `max-w-[1440px]`, fluid gutters `px-4 sm:px-6 md:px-10 lg:px-14`.
- **Editorial Full-Bleed:** Hero and interactive rack bands may break out to `w-full` while internal captions align back to the 12-column gutter.
- **Aspect Ratios (Zero-CLS Contract):**
  - Product cards, PLP tiles, wishlist, search results: **`3:4` (`aspect-[3/4]`)**
  - Editorial campaign hero (desktop / mobile): **`16:9` / `4:5`**
  - 3D Garment Viewer container: **`4:5` or `3:4` fixed aspect wrapper** (never `height: auto` pending GLB!)
  - Fabric macro band: **`16:10` / `4:3`**
- **Border Radius:** Architectural sharpness:
  - Media, editorial frames, product cards, primary CTA buttons: `0px` (`rounded-none`)
  - Form inputs, admin badges, toast alerts: `2px` (`rounded-[2px]`)
  - Color swatches & tiny status indicators only: `rounded-full`
- **Elevation:** Flat hairline hierarchy (`1px solid #E5E2DC`). Soft ambient shadows permitted exclusively on floating drawers, modals, sticky mobile Add-to-Bag bar, and the pulled-forward 3D garment card.

### Z-Index Layer Contract

| Token                 | Value | Layer                                           |
| :-------------------- | :---: | :---------------------------------------------- |
| `--z-base`            |  `0`  | Page flow, 3D rack/viewer canvas                |
| `--z-sticky-media`    | `10`  | Pinned scroll narratives, PDP sticky summary    |
| `--z-header`          | `30`  | Sticky navigation header + announcement bar     |
| `--z-drawer-backdrop` | `40`  | Scrim behind cart/filter/menu drawers           |
| `--z-drawer`          | `50`  | Cart drawer, filter sheet, mobile menu          |
| `--z-modal`           | `60`  | Size guide, step-up MFA dialog, lightbox        |
| `--z-fly-overlay`     | `70`  | Ephemeral pointer-events-none fly-to-cart ghost |
| `--z-toast`           | `80`  | Non-blocking confirmations & errors             |

---

## 5. Motion Tokens (Shared Across CSS, Motion & GSAP)

Exact library choreography rules live in `docs/MOTION_SYSTEM.md`.

```css
/* Added in Phase E2 to packages/ui/src/styles/theme.css */
--ease-editorial: cubic-bezier(0.22, 1, 0.36, 1); /* primary weighted settle */
--ease-silk: cubic-bezier(0.16, 1, 0.3, 1); /* hero & drawer arrival */
--ease-press: cubic-bezier(0.4, 0, 0.2, 1); /* tactile button/swatch tap */
--duration-micro: 180ms;
--duration-ui: 280ms;
--duration-editorial: 520ms;
--duration-hero: 900ms;
```

---

## 6. Component Architecture & Package Boundaries

```text
packages/ui/                         # Pure, framework-light design system primitives (NO 3D, NO business APIs)
├── src/styles/theme.css             # Tokens & Tailwind v4 @theme
├── src/primitives/                  # Button, IconButton, TextField, Select, Checkbox, Badge, Skeleton, Hairline
├── src/overlays/                    # Drawer, Modal, Accordion, Tabs (accessible focus trap & Esc)
└── src/commerce-display/            # PriceTag (paise formatter), SwatchDot, SizeButton, EditorialHeading

apps/storefront/src/components/
├── layout/                          # Dynamic Header, AnnouncementBar, MegaMenu, Footer
├── commerce/                        # ProductCard, FilterBar, VariantSelector, CartDrawer, PinChecker, CheckoutForm
├── motion/                          # MotionPreferencesProvider, ScrollReveal, PageTransition, FlyToCartPortal
└── experience/                      # WebGLBoundary, CapabilityGate, InteractiveRack, GarmentViewer360, Turntable360
```

**Hard Boundary Rules:**

- `packages/ui` **never** imports `three`, `@react-three/fiber`, `gsap`, `lenis`, `packages/db`, or `packages/queue`. This keeps `apps/admin` fast and lightweight.
- Heavy 3D & GSAP ScrollTrigger components live exclusively inside `apps/storefront` behind `dynamic(() => import(...), { ssr: false })` wrappers paired with SSR static markup.

---

## 7. Mandatory States, Accessibility & Copy Tone

### Every Interactive Module Must Define 4 States

1. **Loading:** Dimension-matched stone/ivory shimmer skeletons matching final aspect ratio (`CLS = 0`).
2. **Empty:** Calm editorial copy + single clear navigation CTA (no generic cartoon illustrations).
3. **Error:** Plain-language recovery action + subtle request ID for support (never raw stack traces).
4. **Success / Feedback:** Subtle inline state change + `aria-live="polite"` announcement for cart/wishlist/form events.

### Accessibility Baselines

- Visible `:focus-visible` ring: `2px solid #111111`, `outline-offset: 2px` (or `#F7F5F0` on dark bands).
- Minimum `44×44px` touch targets across mobile controls (including swatches, carousel arrows, close buttons, rack navigation arrows).
- Full keyboard operability for Interactive Rack (Left/Right arrows select garment, Enter opens PDP, Space previews details), 360° Viewer (Left/Right rotate, `+`/`-` zoom, `R` reset), drawers, modals, and checkout.
- Mandatory descriptive `alt` text on every product/editorial image and accessible `aria-label` summary on every 3D canvas (`role="img"` or interactive region with a skip link past the canvas).

### Brand Voice Guidelines

- **Do:** Concrete craft details — _"280 GSM combed Supima jersey. French-seamed shoulders. Cut in Bengaluru."_
- **Don't:** Vague luxury clichés — _"Indulge in timeless sophistication engineered to elevate your everyday wardrobe."_
