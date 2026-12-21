# Aura Elite Clothing — 3D Web Architecture

> **Status:** Proposed Architecture (Phase E0 — Governed by proposed ADR-013, ADR-016)  
> **Core Rule:** The 3D engine is a **pure visual presentation layer**. It consumes read-only catalog/media DTOs and emits user intent callbacks. It **never** owns prices, stock, cart state, payment status, or business rules.

---

## 1. Architectural Strategy: SSR-First WebGL Islands

Next.js 16 App Router renders **every public page as real, crawlable SSR/ISR HTML first** (SEO titles, JSON-LD `Product`/`Offer`/`BreadcrumbList`, prices, legal disclosures, high-res static poster images). Interactive 3D enhances specific **islands** strictly on the client after hydration and capability checks.

```mermaid
flowchart TB
    RSC["Next.js Server Component (SSR / ISR)<br/>Product / CMS DTOs + JSON-LD + Static Poster"] --> Shell["Client Media Frame (Zero-CLS fixed aspect)"]
    Shell --> Poster["Layer 0: Immediate Static Poster (&lt;Image priority&gt;)<br/>Drives LCP &amp; SEO alt text"]
    Shell --> Gate{"CapabilityGate<br/>WebGL2? GPU Tier? Save-Data? Reduced Motion? Flag ON?"}
    Gate -->|"No / Error / Context Lost"| Fallback["Stay on Static Poster Gallery<br/>(or 360° Studio Image Sequence if available)"]
    Gate -->|"Yes (Viewport Visible via IntersectionObserver)"| Dynamic["Lazy dynamic() R3F Canvas Island<br/>(separate JS chunk, ssr: false)"]
    Dynamic --> Fade["Crossfade Poster -> Live 3D once first frame rendered"]
    Dynamic --> Intent["Intent Callbacks Only:<br/>onSelectColor / onInspect / onQuickAdd"]
    Intent --> API["Storefront Commerce State -> API v1<br/>(Authoritative Prices, Stock &amp; Cart)"]
```

**Why This Protects SEO, CWV & Reliability:**

- **LCP** comes from the SSR static poster (`next/image`, AVIF/WebP), **never** from downloading a GLB.
- **CLS = 0** because poster, 360° sequence, and WebGL canvas share an identical locked aspect-ratio wrapper.
- **Zero Single Point of Failure:** If a CDN GLB 404s, WebGL loses context, or a shopper uses a low-end Android phone, **100% of products remain browsable and purchasable**.

---

## 2. Rendering Technology Decision: R3F v9 vs. Spline

| Criterion                               | Custom React Three Fiber (R3F v9) + Three.js + Drei                                                  | Spline Runtime (`@splinetool/react-spline`)                                 |
| :-------------------------------------- | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------- |
| **React 19 / Next 16 Compatibility**    | **Verified:** `@react-three/fiber@9` targets `react >=19 <19.4` (Context7 verified)                  | External runtime wrapper; slower major-version lag                          |
| **Dynamic Catalog Integration**         | **Native:** Swap GLB URLs, variant textures, & hanger counts directly from API DTOs                  | Weak: designed primarily for static baked scenes with hardcoded objects     |
| **Real-Time Fabric Colour / PBR Swaps** | **Full control:** `KHR_materials_sheen`, normal/roughness maps, instant tint/texture swap            | Limited to exposed scene variables                                          |
| **Bundle & Performance Control**        | **Strict:** Tree-shakeable, self-hosted Draco/Meshopt WASM, `frameloop="demand"`, exact `.dispose()` | Heavier opaque runtime; harder to audit/trim                                |
| **CI Determinism & Security / CSP**     | **Strong:** Self-hosted assets on Aura CDN; zero third-party runtime dependency                      | Often pulls external `.splinecode` / runtime assets; complicates strict CSP |
| **Prototype Speed (Concepting)**        | Moderate (code-first)                                                                                | **Very Fast** (visual editor, great for quick E1 look-dev)                  |
| **Ongoing Vendor Cost / Lock-In**       | **$0 / MIT OSS**                                                                                     | Commercial subscription / export tiers                                      |

**Architectural Decision (ADR-013):**

- **Production Core:** Use **Custom R3F v9 + Three.js + `@react-three/drei`** (with `transpilePackages: ["three"]` added to `apps/storefront/next.config.ts` when implemented in E1/E5).
- **Spline Role:** Permitted **exclusively** for rapid visual prototyping in `apps/playground` (E1) or designer mood exploration. Do **not** embed Spline runtime in production commerce routes unless a dedicated ADR justifies an isolated campaign scene passing all budgets in `PERFORMANCE_BUDGET.md`.

---

## 3. Core 3D Experience Modules

### 3.1 `InteractiveClothingRack` (Homepage Signature)

- **Scene Structure:**
  - Brushed-obsidian/brass horizontal rail bar + architectural gallery wall gradient plane (matching `--color-ivory` / `--color-stone`).
  - **Dynamic Slots:** Driven by typed CMS section config (`5–10` featured garments from API — zero hardcoded SKUs).
  - **Garment + Hanger Rig:** Standardized pivot at **hanger hook contact point `(0, 0, 0)`** on the rail axis (`y = railY`), allowing natural pendulum rotation around `Z` (rail-slide swing) and subtle `Y` sway (draft/hover turn).
  - **Physics:** Lightweight spring damper in `useFrame` (no full physics engine like Rapier needed — saves hundreds of KB!). Angular impulse scales with rail drag/wheel velocity, clamped to `±10°` so garments never clip violently.
  - **Interactions:**
    - Horizontal wheel/drag/touch swipe scrubs rail smoothly.
    - Hover/focus shifts selected garment forward (`+Z`), parts neighboring hangers gently (`±0.08m X`), and illuminates subtle rim light.
    - Clicking a swatch inside the overlaid editorial DOM card swaps that garment's material colour live.
    - Clicking _"View Piece"_ or _"Quick Add"_ invokes standard Next.js navigation / Cart API mutations.
- **Accessibility Mirror:** Synchronized hidden/visible semantic horizontal list + Previous/Next/Select keyboard controls (`ArrowLeft`, `ArrowRight`, `Enter`, `Escape`).

### 3.2 `GarmentViewer360` (PDP Three-Tier Progressive Viewer)

Automatically picks the highest supported mode for each product/colorway + device:

| Tier  | Mode                         | Data Source (`MEDIA_PIPELINE.md`)                         | When Used                                                             |
| :---: | :--------------------------- | :-------------------------------------------------------- | :-------------------------------------------------------------------- |
| **1** | **Interactive 3D GLB**       | `role: HERO_3D` (`GLB_MODEL`) + `posterAssetId`           | Device tier `HIGH`/`MEDIUM`, GLB exists & `READY`, reduced motion off |
| **2** | **360° Studio Sequence**     | `role: TURNTABLE_360` (24–36 WebP/AVIF frames) + manifest | No GLB available, low-end GPU fallback, or user preference            |
| **3** | **Editorial Static Gallery** | Standard `GALLERY_PRIMARY` / `GALLERY_SECONDARY` images   | Always available; SSR default, WebGL lost, `Save-Data`, or fallback   |

- **Controls:** `OrbitControls` with horizontal freedom + clamped polar angle (`minPolarAngle`, `maxPolarAngle`), gentle zoom limits, `R` hotkey / button to reset view, optional subtle _"Detail Hotspots"_ rendered as crisp HTML overlays synced to 3D anchors (Fabric, Collar/Stitch, Cuff/Hem).
- **Lighting Rig:** Pre-baked studio HDR environment (`≤ 256 KB` compressed PMREM or procedural `<Environment>` `<Lightformer>` panels — zero external HDR fetch!) + soft key/fill/rim + subtle `<ContactShadows>` baked once (`frames={1}`) for sharp realism at tiny GPU cost.
- **Idle Efficiency:** `frameloop="demand"` when not dragging/animating color transitions; re-renders only on pointer input, resize, or swatch lerp.

### 3.3 `FabricDetailMacro` (Optional Editorial Accent)

High-res normal/roughness shader plane or macro studio photography pair driven by cursor/scroll tilt — ideal for illustrating 280 GSM cotton weave, linen slub, or raw silk sheen with minimal triangle count (`2` triangles).

### 3.4 Post-Launch Boundary: AI Virtual Try-On (Phase E7 / Phase 11)

Virtual Try-On is explicitly **out of MVP launch scope** and isolated behind an adapter interface:

```ts
// Future contract only — NOT implemented in Phases 3–10
export interface VirtualTryOnProvider {
  createSession(input: {
    garmentMediaId: string;
    consentToken: string;
  }): Promise<{ sessionId: string }>;
  generatePreview(input: {
    sessionId: string;
    userPhotoStorageKey: string;
  }): Promise<{ jobId: string }>;
  getStatus(
    jobId: string,
  ): Promise<{ status: "PENDING" | "READY" | "FAILED"; previewUrl?: string }>;
}
```

- **Privacy / DPDP Act Requirements:** Explicit opt-in consent record (`consent_records`), private encrypted upload bucket, automatic **24-hour TTL purge** of customer photos, zero biometric storage without explicit permission, async BullMQ processing (never blocking checkout or holding API connections open).

---

## 4. Device Capability Tiering & Graceful Degradation

Evaluated once client-side inside `CapabilityGate` (memoized, SSR-safe):

| Tier                 | Detection Heuristic                                                                                                                        | 3D Experience Behavior                                                                                   |
| :------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| **`HIGH`**           | WebGL2, non-software renderer, desktop or modern mobile (`deviceMemory ≥ 6` / high GPU tier), no `Save-Data`, reduced motion off           | Full R3F Rack & 360° GLB Viewer, `dpr={[1, 2]}`, studio `<Lightformer>`, baked contact shadow            |
| **`MEDIUM`**         | WebGL2, mid-range mobile (`deviceMemory 3–5` or conservative GPU benchmark), no `Save-Data`                                                | R3F capped `dpr={[1, 1.5]}`, simplified lighting, `MOBILE` LOD GLB if present (else 360° image sequence) |
| **`LOW`**            | No WebGL2, software renderer (`SwiftShader`/`llvmpipe` outside test override), `deviceMemory ≤ 2`, `Save-Data: true`, or poor FPS watchdog | **Skip WebGL download entirely** → serve 360° image sequence (lightweight) or static poster gallery      |
| **`REDUCED_MOTION`** | `prefers-reduced-motion: reduce`                                                                                                           | Disable swing/auto-rotate/parallax; allow manual step-based 360° or static gallery                       |

### Error & Recovery Safeguards

- Every `<Canvas>` is wrapped in a React **`WebGLBoundary` ErrorBoundary**.
- Listen to `webglcontextlost` (`event.preventDefault()`) and `webglcontextrestored`: immediately fall back to the static poster without crashing the product page or losing selected variant/size!
- Runtime FPS circuit breaker (optional QA safeguard): if sustained `< 18 fps` over 3s of interaction, offer/trigger fallback to static/sequence mode.
- **Single Active Context Rule:** Never mount more than **1 active WebGL `<Canvas>`** on screen simultaneously (prevents Safari iOS context eviction crash).

---

## 5. Experimental Playground Isolation (`apps/playground`)

Before writing production 3D/GSAP components inside `apps/storefront`, validate them in an **isolated workspace app** (ADR-016):

```text
apps/playground/                     # Dev-only sandbox (NOT deployed to prod, NOT indexed)
├── package.json                     # Experimental deps (r3f, drei, gsap, lenis, leva, stats-gl, spline test)
├── next.config.ts                   # Strict local dev config; zero prod auth/API secrets
└── src/app/
    ├── page.tsx                     # Experiment index
    ├── rack-poc/                    # Interactive hanger rack + swing physics PoC
    ├── viewer-360-poc/              # GLB vs 360 image sequence comparison
    ├── swatch-material-poc/         # Real-time PBR fabric/colorway switching PoC
    ├── scroll-hero-poc/             # GSAP ScrollTrigger + Lenis hero choreography
    ├── fly-to-cart-poc/             # Flip arc + cart drawer timing PoC
    └── spline-benchmark/            # Side-by-side benchmark vs R3F (deleted or archived after E1)
```

**Why Separate `apps/playground` (Instead of `/playground` in `apps/storefront`):**

- Experimental debug libraries (`leva`, `stats-gl`, `@splinetool/react-spline`, test GLBs) **never** enter `apps/storefront/package.json` or production bundles.
- Zero risk of accidentally exposing draft scenes on `robots.txt`/`sitemap.xml` or weakening storefront CSP headers.
- Shares `@aura/ui` tokens and `@aura/contracts` mock DTOs seamlessly via pnpm workspaces.

---

## 6. Security & CSP Updates Required (`apps/storefront/next.config.ts`)

Currently `apps/storefront/next.config.ts` emits `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy`, **but does not yet emit a `Content-Security-Policy` header**. Before launching 3D assets (Phase E3/E4), add a strict CSP including:

- `default-src 'self'`
- `script-src 'self' 'wasm-unsafe-eval' <nonce/hash rules> <Razorpay checkout domain in P6>` — **no** blanket `'unsafe-eval'`! `'wasm-unsafe-eval'` allows self-hosted Draco/Meshopt WASM decoders only.
- `worker-src 'self' blob:` — required for Three.js `DRACOLoader` / `KTX2Loader` Web Workers.
- `connect-src 'self' <API_URL> <CDN_MEDIA_ORIGIN>` — restricts GLB/texture fetches strictly to Aura's own API & CDN.
- `img-src 'self' <CDN_MEDIA_ORIGIN> data: blob:` — permits image decoding & canvas fallback snapshots.
- `media-src 'self' <CDN_MEDIA_ORIGIN>` — editorial MP4/WebM loops.
- `frame-ancestors 'none'` — reinforces `X-Frame-Options: DENY`.

_(Verify exact Next.js 16 inline script/nonce + Razorpay CSP interaction in Phase E4/P6 before enforcing `Content-Security-Policy` vs `Report-Only`.)_

---

## 7. Memory & Lifecycle Discipline

1. Mount WebGL lazily when near viewport (`IntersectionObserver`, `rootMargin: "200px"`).
2. Prefer **self-hosted** Draco/Meshopt/KTX2 decoders under `/public/decoders/` (never unpinned external CDNs like `gstatic.com` or `unpkg.com`).
3. Explicitly `.dispose()` imperatively created geometries, materials, textures, and render targets on unmount.
4. Clear `useGLTF.clear(url)` cache for departed PDP routes so mobile Safari RAM stays bounded during multi-product browsing.
5. Never import `three` in server components, API routes, `packages/ui`, or `apps/admin`.
