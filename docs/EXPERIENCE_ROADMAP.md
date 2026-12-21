# Aura Elite Clothing — Experience Engineering Roadmap (E0–E7)

> **Status:** Proposed Parallel Track (Synchronized with Commerce Phases P0–P11)  
> **Rule:** Never implement Experience features out of order or weaken Commerce/Security invariants. All 3D/motion modules consume shared `@aura/contracts` DTOs and leave 100% of products purchasable without WebGL.

---

## 1. Parallel Track Alignment

```mermaid
flowchart LR
    subgraph Commerce["Commerce Track (Existing — Preserved)"]
        P2["P2: Auth &amp; RBAC<br/>(Complete)"] --> P3["P3: Catalog, Media<br/>&amp; Inventory"]
        P3 --> P4["P4: Storefront<br/>Core &amp; CMS"]
        P3 --> P5["P5: Cart, Pricing<br/>&amp; Checkout"]
        P4 --> P5
        P5 --> P6["P6: Payments,<br/>Orders &amp; GST"]
        P6 --> P10["P7–P10: Shipping,<br/>Returns, CMS, Launch"]
        P10 --> P11["P11: Post-Launch"]
    end

    subgraph Experience["Experience Engineering Track (New Parallel Track)"]
        E0["E0: Creative Dir,<br/>ADRs &amp; Architecture"] --> E1["E1: Playground<br/>PoCs (Isolated)"]
        E1 --> E2["E2: Design System<br/>&amp; Figma Specs"]
        E0 --> E3["E3: 3D/360 Media<br/>Pipeline &amp; CDN"]
        E2 --> E4["E4: Motion System<br/>&amp; Editorial UI"]
        E3 --> E5["E5: Interactive Rack<br/>&amp; 360° Viewer"]
        E4 --> E5
        E4 --> E6["E6: Fly-to-Cart,<br/>Checkout Calm &amp; QA"]
        E5 --> E6
        E6 --> E7["E7: Virtual Try-On,<br/>AR &amp; Runway Drops"]
    end

    E3 -.->|"Schema &amp; Worker"| P3
    E2 -.->|"Tokens"| P4
    E4 -.->|"UI &amp; Motion"| P4
    E5 -.->|"3D Islands"| P4
    E6 -.->|"Cart &amp; Checkout Polish"| P5
    E6 -.->|"Playwright &amp; CWV Gate"| P10
    E7 -.->|"Adapter Boundary"| P11
```

---

## 2. Phase Breakdown (E0–E7)

### E0 — Creative Direction, Experience Architecture & ADRs _(Complete Upon Owner Review)_

- **Deliverables:** `CREATIVE_DIRECTION.md` (6 concepts + comparison), `DESIGN_SYSTEM.md`, `MOTION_SYSTEM.md`, `THREE_D_ARCHITECTURE.md`, `MEDIA_PIPELINE.md`, `PERFORMANCE_BUDGET.md`, `EXPERIENCE_ROADMAP.md`, ADR-013 to ADR-017, updated `IMPLEMENTATION_ROADMAP.md`, `PROGRESS.md`, `AGENTS.md`.
- **Exit Criteria / Owner Gate:** Select primary homepage concept (recommended: _The Atelier Rail_), confirm launch hero asset mix (CLO 3D / Blender vs. 360° studio photo), approve ADRs 009 & 013–017.

### E1 — Experience Playground & Feasibility PoCs _(~4–6 days; isolated `apps/playground`)_

- **Scope:** Stand up isolated dev-only `apps/playground` (zero prod deps leaked to `apps/storefront`). Build & benchmark 5 small proofs of concept:
  1. **Interactive Clothing Rack PoC:** 5 hanging garments on brushed-brass rail, drag/wheel/swipe scrub, damped pendulum sway, hover lift.
  2. **360° Garment Viewer PoC:** Compare GLB (R3F v9 + Drei) vs. 24-frame image-sequence turntable.
  3. **Real-Time Colourway Switch PoC:** Swap `fabric_primary` PBR color/sheen/normal maps seamlessly without flicker.
  4. **GSAP ScrollTrigger + Lenis Hero PoC:** Masked serif typography + smooth scroll + `prefers-reduced-motion` parity.
  5. **Spline vs. R3F Benchmark:** Side-by-side bundle size, FPS, CSP, and dynamic-data comparison to close ADR-013 empirically.
  6. **Codec Benchmark:** Compare Meshopt vs. Draco + WebP vs. KTX2 on desktop & mobile Chrome/Safari.
- **Dependencies:** Node 22+, sample garment GLB (Blender/free CC0 test mesh or 1 approved Meshy test credit — **ask before paid credits**).
- **Exit Criteria:** Chrome DevTools FPS/memory screenshots recorded; mobile test passed; codec + R3F vs. Spline recommendation confirmed; zero impact on `apps/storefront` bundle.

### E2 — Visual Design System & Figma Alignment _(~4–5 days)_

- **Scope:**
  - Translate approved concept into high-craft Figma screens (Homepage, PLP, PDP desktop+mobile, Cart drawer, Checkout, Empty/Error states) — using Figma MCP if connected.
  - Extend `packages/ui/src/styles/theme.css` with approved additive tokens (`--color-stone`, `--color-espresso`, `--color-hairline-dark`, fluid `clamp()` typography, z-index vars, motion tokens).
  - Build pure accessible UI primitives in `packages/ui` (`PriceTag`, `SwatchDot`, `SizeButton`, `EditorialHeading`, `Drawer`, `Modal`, `Accordion`, `Skeleton`, `Badge`, `Hairline`) — zero 3D/GSAP imports.
- **Exit Criteria:** Zero hardcoded colors/fonts; WCAG 2.2 AA contrast verified on all pairs; admin builds cleanly with zero bundle bloat.

### E3 — Media Pipeline, 3D Contracts & CDN Readiness _(~4–6 days; synced with Phase 3)_

- **Scope:**
  - Extend Phase 3 Prisma schema with `media_assets` & `product_media` (color-scoped media sharing, `GLB_MODEL`, `TURNTABLE_360`, `poster_asset_id`, checksum, tri count, codec).
  - Add Zod `.strict()` contracts in `packages/contracts` for media assets, 360° manifests, and camera/hanger metadata.
  - Upgrade `apps/worker` `media.processor`: magic-bytes + glTF binary v2 chunk validation, reject external URIs, EXIF strip, mandatory poster check, immutable `sha256_12` key layout.
  - Update `apps/admin` catalog screens with optional GLB/360° uploader, validation status badges, poster preview check, and camera preset editor.
  - Configure MinIO/R2 CORS, immutable `Cache-Control`, self-hosted Draco/Meshopt WASM decoders, and CSP headers in `apps/storefront/next.config.ts`.
  - Seed realistic catalog sample media (mix of standard 2D, 360° sequence, and 1–3 optimized GLB garments).
- **Exit Criteria:** Corrupt/oversized/scripted GLB rejected by worker; product without 3D still publishes cleanly; CDN cache & CORS verified; **3D publish remains strictly optional**.

### E4 — Motion System & Editorial Storefront UI _(~1–1.5 weeks; synced with Phase 4)_

- **Scope:**
  - Install approved production deps (`motion`, `gsap`, `@gsap/react`, optional `lenis` — justify each per AGENTS rule 12).
  - Implement `MotionPreferencesProvider`, `SmoothScrollProvider` (desktop non-checkout only), `ScrollReveal`, `RouteTransitionRule`, `CinematicHero` (SSR poster + scroll reveal).
  - Build dynamic Storefront Header/MegaMenu, PLP (hover alt image, swatch switching, URL-synced filters, animated filter sheet), PDP editorial gallery (zoom, sticky specs, Legal Metrology disclosures, size guide modal, mobile sticky ATC), Search, Wishlist, Account shell.
  - Extend `homepage_sections` CMS read layer for `CINEMATIC_HERO`, `INTERACTIVE_RACK`, `LOOKBOOK_REEL`, `FABRIC_STORY`, `SHOP_THE_LOOK`.
- **Exit Criteria:** Zero hardcoded categories; `prefers-reduced-motion` verified; instant SSR visibility on JS disabled; Chrome DevTools trace free of layout thrashing.

### E5 — Signature 3D Experiences _(~1.5 weeks; synced with Phase 4–5)_

- **Scope:**
  - Add production `three`, `@types/three`, `@react-three/fiber@9`, `@react-three/drei` (minimal imports) to `apps/storefront` + `transpilePackages: ["three"]` in `next.config.ts`.
  - Implement `WebGLBoundary`, `CapabilityGate` (`HIGH`/`MEDIUM`/`LOW`/`REDUCED_MOTION`), kill-switch feature flags.
  - Production **`InteractiveClothingRack`** fed strictly by API CMS DTOs, keyboard-accessible mirror list, color switching, quick inspect overlay, static rail fallback.
  - Production **`GarmentViewer360`** with 3-tier automatic fallback (GLB → 360° Studio Sequence → Static Gallery), fabric hotspots, PBR colourway swap, `frameloop="demand"`, route-leave memory disposal.
- **Exit Criteria:** Single WebGL context rule upheld; `webglcontextlost` recovers cleanly without losing selected SKU; Heap snapshot across 5 PDP navigations shows zero monotonic VRAM/memory leak; 100% purchasable with WebGL off.

### E6 — Cart Choreography, Checkout Calm & Performance Hardening _(~5–7 days; synced with Phase 5–6 & P10)_

- **Scope:**
  - GSAP Flip **fly-to-cart** arc overlay + crisp Bag count tick + reduced-motion fallback.
  - Premium slide-over **Cart Drawer** (free-shipping hairline bar, qty steppers, inline coupon feedback, stock/price drift warnings).
  - Enforce **Calm Mode Checkout** (`0 KB` Three.js / ScrollTrigger / Lenis verified in bundle report!).
  - Full mobile & desktop Lighthouse CI pass, Chrome DevTools visual audit, Playwright visual regression + reduced-motion + WebGL-disabled E2E tests.
- **Exit Criteria:** All `PERFORMANCE_BUDGET.md` gates green; zero console/hydration errors; WCAG 2.2 AA audit passes.

### E7 — Post-Launch Experience Innovation _(Phase 11 Backlog — Not MVP)_

- Optional **AI Virtual Try-On** behind `VirtualTryOnProvider` adapter (explicit DPDP consent, 24h auto-purge private bucket, async BullMQ).
- **iOS AR Quick Look** (`.usdz`) / Android Scene Viewer on flagship pieces.
- Seasonal limited-edition **3D Showroom / Runway Drop** microsites.
- Cloth simulation micro-physics (wind/drape shaders) for high-tier desktop GPUs.

---

## 3. MCP Servers, Plugins & Tooling Governance

### Current Environment Status (Verified Live — 20 Dec 2026)

- **Connected & Verified Live:**
  - **Blender MCP (`blender`)** — Blender `5.3.1`, addon v2.9, protocol v22 (local `execute_code` / `get_scene_info` / `get_viewport_screenshot` active; external asset libs & AI generators currently `"off"`).
  - **Figma MCP (`figma_figma`)** — Authenticated Starter team (`seat: "View"`, `code_layers_enabled: true`, `specs_enabled: true`).
  - **Spline MCP (`spline`)** — Authenticated Free plan (**20 tool calls/day limit**, `0/20` used today — use intentionally!).
- **Connected in Tool Registry:** **Chrome DevTools MCP** (`chrome-devtools`), **Playwright MCP** (`playwright`), **Context7 MCP** (`context7` / `context7_context7`), **shadcn MCP** (`shadcn`), **Google Stitch MCP** (`stitch` / `stitch_StitchMCP`), **Penpot MCP** (`penpot`).
- **Skills Installed:** `frontend-design`, full `figma-*` suite, `stitch-*` suite, `chrome-devtools`, `debug-optimize-lcp`, `a11y-debugging`, `memory-leak-debugging`, `context7-mcp`, `brainstorming`, `writing-plans`, `verification-before-completion`.
- **Not Connected Right Now:** Standalone **Meshy MCP**, **Higgsfield MCP**, **21st.dev MCP**.

### Priority & Governance Matrix (12 Tools Evaluated)

| Tool / MCP                | Role in Aura Elite                                         | Target Phase | Status                                        | Security / Cost Rule                                 |
| :------------------------ | :--------------------------------------------------------- | :----------: | :-------------------------------------------- | :--------------------------------------------------- |
| **Figma MCP**             | Design tokens, editorial layouts, handoff                  |      E2      | **Connected (Live — View/Starter)**           | No prod secrets or customer data                     |
| **Chrome DevTools MCP**   | Live rendered visual inspection, CWV, heap/FPS profiling   |  E1, E4–E6   | **Connected**                                 | Run against local/staging only                       |
| **Context7 MCP**          | Current API docs (Next 16, R3F v9, GSAP, Prisma 7)         |     All      | **Connected**                                 | Never send secrets/private code                      |
| **Blender MCP**           | Retopology, UVs, hanger pivot, PBR baking, GLB QA          |    E1, E3    | **Connected (Live — Blender 5.3.1)**          | Local asset files; external AI generators `"off"`    |
| **Spline MCP**            | Rapid E1 visual prototyping only (not prod runtime)        |      E1      | **Connected (Live — Free, 20 calls/day)**     | Conserve daily quota; no prod secrets                |
| **Playwright MCP / CLI**  | Automated E2E + visual regression + WebGL-off checks       |   E6, P10    | **Connected (MCP)** + CLI in P10              | Run against Docker/staging mock data                 |
| **Google Stitch MCP**     | Rapid early concept exploration                            |    E0–E2     | **Connected** (`stitch` + `stitch_StitchMCP`) | Never replace final editorial direction              |
| **shadcn MCP**            | Accessible headless primitives for **admin** & dialogs     |    E2, P3    | **Connected**                                 | Strip default styling to Aura tokens                 |
| **Frontend Design Skill** | Anti-generic luxury editorial craftsmanship                |    E2, E4    | **Installed** (`frontend-design`)             | Enforce zero AI clichés                              |
| **Penpot MCP** _(bonus)_  | Open-source design canvas / fallback spec inspection       |   Optional   | **Connected**                                 | No prod secrets or customer data                     |
| **Meshy MCP**             | Base 3D meshes / accessories (always refined in Blender!)  |    E1, E3    | Not connected (Marketplace plugin available)  | **Ask before paid credits!**                         |
| **Higgsfield MCP**        | Campaign mood films / editorial video loops                |    E1, E3    | Not connected (requires custom MCP)           | **Ask before paid credits!** Verify garment fidelity |
| **21st.dev MCP**          | Selective micro-interaction reference (never copy blindly) |    E2, E4    | Not connected (requires custom MCP)           | Adapt strictly to Aura design tokens                 |

### Non-Negotiable MCP Safety Rules

1. **Zero Sensitive Data:** Never send `.env` files, credentials, API keys, database dumps, or real customer PII to any external MCP server.
2. **Paid Credit Gate:** Always request explicit user approval before invoking paid generation credits (Meshy, Tripo, Higgsfield, Spline exports).
3. **No Unverified AI Code/UI:** Inspect every rendered layout visually in Chrome DevTools / Playwright before sign-off.
4. **No Generic UI Leakage:** Every reference from 21st.dev, Aceternity, React Bits, or Magic UI must be stripped to Aura's editorial tokens (`DESIGN_SYSTEM.md`) and pass `PERFORMANCE_BUDGET.md`.

---

## 4. Key Risks & Mitigations

| Risk                                                     | Severity | Mitigation                                                                                                  |
| :------------------------------------------------------- | :------: | :---------------------------------------------------------------------------------------------------------- |
| **Mobile GPU crashes / sluggish 4G load**                |   High   | SSR poster LCP, `CapabilityGate`, single active `<Canvas>`, `LOD: MOBILE`, 360° sequence & static fallbacks |
| **3D asset bottleneck delays catalog launch**            |   High   | 3D strictly optional on publish gate; launch with hero 6–10 pieces in 3D/360° and expand incrementally      |
| **AI 3D / video inaccurately depicts garment fit/color** |   High   | Mandatory Blender QA & real photography comparison before publishing (prevents return-rate spikes)          |
| **Bundle bloat degrades `/checkout` conversion**         |   High   | Dynamic imports + zero Three.js/GSAP/Lenis on `/checkout` enforced in CI bundle check                       |
| **WebGL memory leaks across SPA navigation**             |  Medium  | Explicit `.dispose()`, `useGLTF.clear()`, DevTools heap snapshot gate in E5/E6                              |
| **GSAP + Motion + Lenis fight over scroll/DOM**          |  Medium  | Strict ownership matrix (`MOTION_SYSTEM.md`), `useGSAP()` auto-cleanup, Lenis off on mobile/checkout        |
| **CSP breaks WASM decoders or CDN textures**             |  Medium  | Self-hosted decoders in `/public/decoders/`, tested `Report-Only` → enforced CSP in E4                      |
