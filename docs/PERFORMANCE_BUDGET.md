# Aura Elite Clothing — Performance, Accessibility & Quality Budgets

> **Status:** Active Engineering Budget (Phase E0 — Enforced starting Phase E4/E6 & CI Phase 10)  
> **Reference Baseline:** Mid-range Indian Android device (e.g., Snapdragon 6xx/7xx, 4 GB RAM, `4G` throttled ~10 Mbps / 150ms RTT) **AND** Desktop (`1440×900`, fast broadband).

---

## 1. Core Web Vitals & Storefront Loading Budgets

| Metric                              |           Target (Good)            | Hard Fail Threshold | Route Scope                               |
| :---------------------------------- | :--------------------------------: | :-----------------: | :---------------------------------------- |
| **LCP (Largest Contentful Paint)**  | `≤ 2.2s` mobile / `≤ 1.5s` desktop |      `> 2.5s`       | Homepage, PLP, PDP                        |
| **INP (Interaction to Next Paint)** |             `≤ 150ms`              |      `> 200ms`      | All storefront routes                     |
| **CLS (Cumulative Layout Shift)**   |              `≤ 0.02`              |       `> 0.1`       | All routes (strict `0` on poster→3D swap) |
| **TTFB (Time to First Byte)**       |       `≤ 400ms` (cached RSC)       |      `> 800ms`      | Public catalog & CMS                      |
| **FCP (First Contentful Paint)**    |          `≤ 1.4s` mobile           |      `> 1.8s`       | Homepage, PLP, PDP                        |
| **Lighthouse Performance**          |   `≥ 90` desktop / `≥ 80` mobile   |    `< 75` mobile    | Homepage, PLP, PDP                        |
| **Lighthouse Accessibility**        |               `≥ 98`               |       `< 95`        | All routes including `/checkout`          |

> **Rule:** Above-the-fold LCP **must** always be driven by the SSR `<Image priority>` poster, never by WebGL shader compile or GLB network fetch.

---

## 2. JavaScript & Asset Bundle Budgets (Gzipped / Compressed)

| Bundle Segment                                                                  | Budget Target | Hard Cap | Enforcement                                            |
| :------------------------------------------------------------------------------ | :-----------: | :------: | :----------------------------------------------------- |
| **Initial Storefront Route JS** (`/`, `/collections/*`, `/products/*`)          |  `≤ 160 KB`   | `200 KB` | Next.js build analyzer / CI check                      |
| **Checkout / Auth / Account JS** (`/checkout`, `/login`, `/account`)            |  `≤ 130 KB`   | `170 KB` | **0 KB Three.js, 0 KB GSAP ScrollTrigger, 0 KB Lenis** |
| **Lazy 3D Chunk** (R3F + Three + Drei subset, loaded _only_ on `HIGH`/`MEDIUM`) |  `≤ 280 KB`   | `350 KB` | Dynamic `import()` split verified in bundle report     |
| **Motion Chunk** (GSAP + ScrollTrigger + Flip)                                  |   `≤ 45 KB`   | `60 KB`  | Tree-shaken plugin imports only                        |
| **Self-Hosted WASM Decoders** (`/public/decoders/`)                             |  `≤ 120 KB`   | `200 KB` | Lazy-fetched only when GLB uses codec                  |
| **Fonts** (`Cormorant Garamond` + `Manrope` WOFF2 subsetted)                    |   `≤ 95 KB`   | `120 KB` | `next/font/google` build check                         |

---

## 3. Real-Time 3D & GPU Performance Budgets

| Metric                                                |      Desktop (`HIGH`)      |   Mobile (`HIGH`/`MEDIUM`)   | Notes                                                   |
| :---------------------------------------------------- | :------------------------: | :--------------------------: | :------------------------------------------------------ |
| **Active WebGL Contexts / Page**                      |          **`1`**           |           **`1`**            | Never mount 2 simultaneous `<Canvas>` elements          |
| **Frame Rate (During Interaction)**                   |         `≥ 60 fps`         |   `≥ 40 fps` (target `60`)   | Use `frameloop="demand"` when idle                      |
| **Rack Total Scene Triangles** (all visible garments) |        `≤ 150,000`         |          `≤ 80,000`          | Use `STANDARD` LOD per rack garment                     |
| **PDP 360° Single Garment Triangles**                 |         `≤ 60,000`         |          `≤ 25,000`          | `HERO` vs `MOBILE` LOD                                  |
| **Draw Calls per Frame**                              |           `≤ 45`           |            `≤ 25`            | Share materials / instanced hooks & rail                |
| **Texture VRAM (Estimated)**                          |         `≤ 120 MB`         |          `≤ 48 MB`           | Use KTX2/WebP, cap 2048 desktop / 1024 mobile           |
| **Initial 3D Download on Rack Viewport**              |      `≤ 6.0 MB` total      |       `≤ 3.5 MB` total       | Stream visible 3–5 garments first, lazy-load rail wings |
| **Single PDP GLB Transfer**                           | `≤ 3.5 MB` (target `2 MB`) | `≤ 1.5 MB` (target `900 KB`) | Else auto-serve 360° image sequence                     |

### 360° Image Sequence Budget (Tier 2 Fallback)

- `24–36` frames per garment colorway, WebP/AVIF at `720×960` (mobile) / `1080×1440` (desktop).
- Average `25–45 KB` / frame → total sequence **`≤ 1.5 MB`** (lazy-fetched on interaction / proximity, frame `0` IS the static poster!).

### Hero Editorial Video Budget (If Used)

- Muted looping MP4 (H.264) / WebM (VP9), `≤ 8–12s`, `720p` mobile / `1080p` desktop, **`≤ 3.5 MB`**, `preload="none"` or `"metadata"`, mandatory poster frame. Never auto-play if `Save-Data` or `prefers-reduced-motion` is active.

---

## 4. Graceful Degradation & Feature Kill Switches

Feature flags controlled via environment/store config (zero redeploy needed for emergency rollback):

| Flag                          |  Default (Launch Target)   | Effect When `false`                          |
| :---------------------------- | :------------------------: | :------------------------------------------- |
| `FEATURE_INTERACTIVE_RACK_3D` | `true` (after E5 sign-off) | Serves crisp horizontal editorial look rail  |
| `FEATURE_PDP_3D_VIEWER`       | `true` (after E5 sign-off) | Serves 360° image sequence or static gallery |
| `FEATURE_SMOOTH_SCROLL`       |   `true` (desktop only)    | Reverts to native browser scroll             |
| `FEATURE_FLY_TO_CART`         | `true` (after E6 sign-off) | Instant subtle bag badge tick + toast        |
| `FEATURE_VIRTUAL_TRY_ON`      | `false` _(post-launch E7)_ | Hidden completely                            |

---

## 5. Verification & Visual Regression Testing Strategy

### Automated Checks

1. **Bundle Audit (`@next/bundle-analyzer` or Next build JSON):** Verify `/checkout` contains zero `three`/`gsap`/`lenis` modules.
2. **Lighthouse CI (Desktop + Mobile Throttled):** Homepage, PLP, PDP, Checkout against thresholds above.
3. **Playwright E2E & Visual Regression Matrix (Phase E6 / Phase 10):**
   - Desktop `1440×900` — Normal motion, Reduced motion (`reducedMotion: "reduce"`), WebGL disabled/fallback mode.
   - Mobile `390×844` — Normal, Reduced motion, Touch swipe rack, Sticky Add-to-Bag, Cart drawer, Checkout.
   - Assert **zero console errors**, **zero unhandled rejections**, **zero hydration warnings**, and **100% purchasability with WebGL disabled**.
4. **Chrome DevTools Inspection Protocol (Mandatory Before Sign-Off):**
   - Inspect real rendered frames (desktop + mobile) — never trust blind code generation.
   - Capture Performance trace during rack scrub & hero scroll (check scripting time, layout thrash, GPU frame drops).
   - Capture Memory heap snapshot across 5 consecutive PDP navigations (verify WebGL texture/geometry disposal — zero monotonic climb).
   - Inspect Network tab under `Fast 4G` throttling (confirm poster loads before GLB, immutable CDN cache headers set).

### Pre-Launch Hard Acceptance Gate

- No Experience feature enters `main` / production if it breaks **WCAG 2.2 AA**, pushes `/checkout` over JS budget, leaks GPU memory across route navigations, or prevents purchasing a product when WebGL is disabled.
