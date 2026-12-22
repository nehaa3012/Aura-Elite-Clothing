# Experience Phase E1 Progress Tracker — Isolated Playground & 3D PoCs

**Started:** 20 Dec 2026  
**Completed:** 20 Dec 2026  
**Scope:** Dev-only isolated workspace `apps/playground` (port `3002`, verified on `:3012` because `:3002` was already bound locally), Blender 5.3.1 local garment `.glb` + poster + 360° turntable assets, and 5 interactive experience proofs of concept prior to Phase 3 / Phase 4 production integration.  
**Hard Rule:** Zero experimental 3D/GSAP/Lenis dependencies added to `apps/storefront`, `apps/admin`, or `packages/ui` (`ADR-013`–`ADR-017`).  
**Master Trackers:** [PROGRESS.md](PROGRESS.md) | [EXPERIENCE_ROADMAP.md](EXPERIENCE_ROADMAP.md)

---

## Summary

|  #  | Task                                                    | Status   | Notes                                                                    |
| :-: | :------------------------------------------------------ | :------- | :----------------------------------------------------------------------- |
|  1  | Dedicated E1 tracker & workspace config check           | **Done** | Created `docs/EXPERIENCE_E1_PROGRESS.md`                                 |
|  2  | Scaffold isolated `apps/playground` workspace (`:3002`) | **Done** | Next 16.5.3, Tailwind 4, R3F v9, Drei v10, GSAP, Lenis, Motion           |
|  3  | Author 4 tailored garments + hangers in Blender 5.3.1   | **Done** | `.glb` (`fabric_primary`, `hanger_body`, `hanger_hook`), pivot `(0,0,0)` |
|  4  | Render static posters + 24-frame 360° turntable         | **Done** | 4 `3:4` studio posters + 24-frame `blazer` JPEG turntable (`304 KB`)     |
|  5  | Build `/rack-poc` (Interactive Atelier Clothing Rack)   | **Done** | Brass rail, pendulum sway, drag/keyboard scrub, swatches, fallback       |
|  6  | Build `/viewer-360-poc` (3-Tier Garment Viewer)         | **Done** | GLB 3D ↔ 360° turntable ↔ static poster + crisp `20px` hotspot pins      |
|  7  | Build `/scroll-hero-poc` (GSAP ScrollTrigger + Lenis)   | **Done** | SSR-visible hero, masked reveal, desktop Lenis, reduced-motion toggle    |
|  8  | Build `/fly-to-cart-poc` (Arc + Premium Cart Drawer)    | **Done** | GSAP curved arc ghost, Motion drawer, `AURA10`, Calm Checkout modal      |
|  9  | Build `/concepts-preview` (Concepts 4, 5 & 6 previews)  | **Done** | Split Index, Cutting Table, Runway Sequence + Shop-the-Look drawer       |
| 10  | Build, lint, typecheck & visual/perf verification       | **Done** | Inspected desktop (`1440×900`), mobile (`390×844`) & reduced motion      |
| 11  | Sync results into `docs/PROGRESS.md` & handoff note     | **Done** | Ready for Phase 3 + E3 (Catalog, Extended Media & Worker Validator)      |

**Completed:** 11 / 11 tasks (100%)

---

## Detailed Verification Checklist

### Workspace Isolation (`ADR-016`)

- [x] `apps/playground` auto-included via `pnpm-workspace.yaml` (`apps/*`)
- [x] Experimental deps (`three`, `@react-three/fiber`, `@react-three/drei`, `gsap`, `@gsap/react`, `lenis`, `motion`) installed strictly in `apps/playground/package.json`
- [x] `apps/playground/next.config.ts` sets `transpilePackages: ["three", "@aura/ui", "@aura/utils"]` and `X-Robots-Tag: noindex, nofollow`
- [x] Zero changes made by E1 to `apps/storefront`, `apps/admin`, `apps/api`, `apps/worker`, or `packages/ui`

### 3D Asset & Fallback Pipeline (`ADR-015`, `ADR-017`)

- [x] `blazer.glb` exported from Blender 5.3.1 (hanger hook at `(0,0,0)`, Y-up, named materials)
- [x] `overshirt.glb` exported from Blender 5.3.1
- [x] `trousers.glb` exported from Blender 5.3.1 (draped trouser-bar hanger)
- [x] `dress.glb` exported from Blender 5.3.1 (column midi silhouette)
- [x] All GLBs far under size budget (`52–92 KB` each vs. `≤ 1,200 KB` target)
- [x] Static `3:4` editorial poster images rendered for all 4 pieces
- [x] 24-frame 360° JPEG turntable sequence rendered for `blazer` (`304 KB` total)

### Interactive PoCs

- [x] `/` — Playground Atelier index & live Blender asset capsule
- [x] `/rack-poc` — Brushed-brass rail, spring pendulum swing, scrub, hover lift, live PBR colourway swap, keyboard mirror, static fallback toggle
- [x] `/viewer-360-poc` — Live 3D GLB ↔ 360° Turntable ↔ Static Gallery switcher, `20px` fabric hotspots, `frameloop="demand"`, `webglcontextlost` recovery
- [x] `/scroll-hero-poc` — GSAP ScrollTrigger + `@gsap/react` (`useGSAP`) + desktop-only Lenis + reduced-motion parity
- [x] `/fly-to-cart-poc` — Add-to-Bag fly arc + Motion slide-over Cart Drawer + free-shipping hairline bar + qty steppers
- [x] `/concepts-preview` — Interactive tabs for Split Index (C4), Cutting Table (C5), and Runway Sequence (C6)

### Visual & Engineering QA

- [x] `pnpm --filter @aura/playground typecheck` passes
- [x] `pnpm --filter @aura/playground lint` passes
- [x] `pnpm --filter @aura/playground build` passes (8/8 static routes)
- [x] Desktop (`1440×900`) & Mobile (`390×844`) visually inspected via Chrome DevTools MCP
- [x] Visual fixes applied & re-verified: hotspot `distanceFactor` removed (`20px` crisp pins), desktop rack symmetrically centered, mobile rack focuses active garment, header brand `whitespace-nowrap`
- [x] `prefers-reduced-motion: reduce` visually verified (`Device tier: REDUCED_MOTION`, static fallback rail rendered with zero WebGL)
- [x] `canvasCount === 1` verified on `/rack-poc` and `/viewer-360-poc`; zero console errors on all 5 PoC routes

---

## Asset & Benchmark Log (Measured)

| Asset / Benchmark                          | Measured Value         | Target               | Status   |
| :----------------------------------------- | :--------------------- | :------------------- | :------- |
| `blazer.glb` size / tris                   | `92 KB` / `4,796 tris` | `≤ 1.2 MB` / `≤ 20k` | **Pass** |
| `overshirt.glb` size / tris                | `85 KB` / `4,396 tris` | `≤ 1.2 MB` / `≤ 20k` | **Pass** |
| `trousers.glb` size / tris                 | `52 KB` / `2,608 tris` | `≤ 1.2 MB` / `≤ 20k` | **Pass** |
| `dress.glb` size / tris                    | `54 KB` / `2,808 tris` | `≤ 1.2 MB` / `≤ 20k` | **Pass** |
| 24-frame turntable (`blazer`) total size   | `304 KB` (JPEG q82)    | `≤ 1.5 MB`           | **Pass** |
| Active WebGL contexts on `/rack-poc`       | `1`                    | `1`                  | **Pass** |
| Active WebGL contexts on `/viewer-360-poc` | `1`                    | `1`                  | **Pass** |
| Console errors on PoC routes               | `0`                    | `0`                  | **Pass** |
| Spline vs. R3F decision                    | R3F v9 confirmed       | `ADR-013`            | **Pass** |

---

## Open Follow-Ups for E3 / Production (Honest Limitations)

- **Hero garment photorealism:** Current Blender 5.3.1 garments are clean procedural E1 architectural stand-ins. For **production launch SKUs (E3 / Phase 4)**, replace or upgrade hero pieces with **CLO 3D / Marvelous Designer** cloth simulations (or Blender-retopologized Meshy/Tripo meshes) with baked normal/weave/roughness fabric textures.
- **Meshopt vs. Draco codec benchmark:** Run `@gltf-transform/cli` comparison once larger production CLO 3D garments (`1–3 MB` raw) arrive in E3.
- **Unobserved pre-existing change:** Unrelated files inside `apps/storefront/` (`components.json`, `src/components/`, `package.json`, `globals.css`, `layout.tsx`) and `apps/*/AGENTS.md` were already present in git working tree and left untouched by E1.
- **Next Phase:** **Phase 3 + Experience E3** (Catalog, Variants, Inventory, `media_assets` + color-scoped `product_media`, Worker glTF v2 validator, Admin media uploader, MinIO/R2 CORS & CSP).
