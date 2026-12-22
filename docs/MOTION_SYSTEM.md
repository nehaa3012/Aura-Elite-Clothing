# Aura Elite Clothing — Motion System & Choreography Specification

> **Status:** Proposed Architecture (Phase E0 — Governed by proposed ADR-014)  
> **Core Principle:** **Weighted Couture Physics** — motion feels like heavy tailored drape, linen settling, and brushed hardware gliding on a track. Zero bounce, zero gimmicks, zero scroll fighting.

---

## 1. Library Ownership Matrix (Preventing Conflicts)

Multiple animation tools must **never** animate the same property on the same DOM node simultaneously.

| Layer / Library                            | Exact Responsibility                                                                                                                        | Why This Tool                                                                             | Hard Prohibition                                                                                                                                       |
| :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CSS Transitions**                        | Hover color/opacity, hairline underline draw, swatch active ring, focus outline                                                             | Zero JS runtime cost, compositor-only                                                     | No multi-stage scroll orchestration                                                                                                                    |
| **Motion (`motion/react`)**                | React state transitions: Cart drawer, Filter sheet, Modal, Accordion, Tab indicator (`layoutId`), Image swatch crossfade, `AnimatePresence` | Declarative React lifecycle & exit animations                                             | Do **not** drive scroll-scrubbed timelines or 3D loops                                                                                                 |
| **GSAP 3 + ScrollTrigger + `@gsap/react`** | Scroll-scrubbed editorial hero, pinned chapter transitions, masked serif text reveals, staggered look grids, Flip **fly-to-cart** arc       | Best-in-class timeline precision, scrubbing, Flip math, automatic cleanup via `useGSAP()` | Do **not** animate React-unmounting modal state; never leak ScrollTriggers outside `useGSAP`                                                           |
| **Lenis (Optional)**                       | Subtle damped wheel smoothing on **desktop storefront marketing/PLP/PDP only**, synced to `gsap.ticker`                                     | Cohesive editorial scroll feel                                                            | **Off** on mobile/touch, **off** on `prefers-reduced-motion`, **off** on `/checkout`, `/account`, `/admin`, and whenever any modal/drawer locks scroll |
| **Three.js / R3F (`useFrame`)**            | Hanger pendulum swing, rack camera dolly, 360° orbit damping, fabric light shimmer, PBR material color interpolation                        | Runs directly in WebGL render loop without React re-renders                               | Never call `setState` inside `useFrame`                                                                                                                |

> **Compatibility Verification (Context7):** `@gsap/react` provides `useGSAP()` as a drop-in SSR-safe replacement for `useLayoutEffect()` that wraps timelines/ScrollTriggers in `gsap.Context` and automatically reverts on unmount (`scope`, `dependencies`, `revertOnUpdate`, `contextSafe`).  
> **Note on existing docs:** `docs/UI_UX_GUIDELINES.md` originally referenced "Framer Motion" only; ADR-014 updates this cleanly to the layered architecture above (`motion` + `gsap` + `lenis` + `R3F`).

---

## 2. Physics & Timing Language

| Archetype                  |         Duration         | Easing / Spring                          | Feel                             |
| :------------------------- | :----------------------: | :--------------------------------------- | :------------------------------- |
| **Micro Tap / Focus**      |       `150–180ms`        | `cubic-bezier(0.4, 0, 0.2, 1)`           | Crisp, responsive confirmation   |
| **UI State / Swatch**      |       `240–320ms`        | `cubic-bezier(0.22, 1, 0.36, 1)`         | Weighted editorial settle        |
| **Drawer / Sheet**         |       `380–460ms`        | `cubic-bezier(0.16, 1, 0.3, 1)`          | Smooth glide, zero overshoot     |
| **Fly-to-Cart Arc**        |       `550–680ms`        | GSAP `power3.inOut` + slight scale taper | Satisfying tactile toss into bag |
| **Editorial Reveal**       |       `650–900ms`        | `cubic-bezier(0.22, 1, 0.36, 1)`         | Unhurried magazine page turn     |
| **Hanger Sway**            | Continuous damped spring | `stiffness: 90, damping: 14, mass: 1.4`  | Physical garment inertia on rail |
| **360° Turntable Inertia** |  `dampingFactor: 0.06`   | Exponential angular decay                | Heavy museum pedestal feel       |

**Global Compositor Rule:** Animate **`transform`**, **`opacity`**, and **`clip-path`** exclusively on DOM elements. Never animate `width`, `height`, `top`, `left`, `margin`, or `filter: blur()` on scroll.

---

## 3. Interaction Choreography Catalog

| Experience                        | Trigger                      | Desktop Animation                                                                                                                                                                                                                                                                                | Mobile / Touch                                                                           | `prefers-reduced-motion: reduce`                                     |
| :-------------------------------- | :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| **Cinematic Hero**                | Mount + Scroll (`0 → 100vh`) | Immediate SSR poster visible; subtle clip/scale settle (`1.04 → 1.0`), masked serif line rise, hairline rule draw. Scroll slowly lifts media parallax (`±6%` Y) + fades caption.                                                                                                                 | Lighter parallax (`±3%`), native scroll                                                  | Zero parallax, instant opacity settle (`≤150ms`)                     |
| **Interactive Clothing Rack**     | Drag / Wheel / Arrow / Hover | Horizontal rail translation with velocity-coupled hanger tilt (`±8°` clamped); hovered garment shifts forward (`+Z`) and neighbors part softly (`±4% X`).                                                                                                                                        | Native horizontal snap-swipe fallback or touch-friendly rail drag                        | Static horizontal lookbook rail with smooth scroll snapping          |
| **Colourway Switching**           | Swatch Click                 | 3D: smooth PBR albedo/sheen lerp (`280ms`) + optional texture crossfade. 2D: `AnimatePresence` opacity crossfade (`250ms`). Zero layout jump.                                                                                                                                                    | Same (instant cached preview)                                                            | Instant image/color swap                                             |
| **Collection / Route Transition** | Internal Link Click          | Thin `1px` obsidian/gold top progress rule + calm vertical fade-lift (`12px → 0`, `280ms`) without blocking back/forward navigation or scroll restoration.                                                                                                                                       | Instant fade (`180ms`)                                                                   | Native instant navigation                                            |
| **Animated Product Gallery**      | Scroll / Thumb Click         | PDP desktop sticky specs beside smooth scrolling gallery frames with subtle scale reveal; lightbox zoom with smooth pan.                                                                                                                                                                         | Swipeable snap carousel with hairline progress indicator                                 | Static swap / native snap                                            |
| **Fly-to-Cart**                   | Add-to-Bag Click             | Small cropped thumbnail ghost (`pointer-events-none`, fixed overlay) flies along a curved quadratic path from the clicked CTA/card to the Header Bag icon; Bag count ticks subtly (`1.0 → 1.18 → 1.0`). Cart drawer opens optionally after `220ms` delay (or stays toast-only on quick-add PLP). | Short upward fade-arc toward bottom/top bag icon (or crisp micro-toast if bag offscreen) | No flying ghost — subtle bag count update + `aria-live` announcement |
| **Premium Cart Drawer**           | Bag Click / Post-Add         | Slide-over from right (`x: 100% → 0`, `420ms`), scrim fade, staggered line-item reveal (`30ms` step), smooth free-shipping hairline bar grow, inline qty number tick.                                                                                                                            | Bottom/right full-height sheet (`92vw` max)                                              | Simple opacity fade open/close                                       |
| **Checkout Flow**                 | Navigate to `/checkout`      | **Calm Mode:** Lenis disabled, zero parallax, zero 3D canvas, crisp step fades (`200ms`) and instant validation feedback.                                                                                                                                                                        | Native scroll, zero distractions                                                         | Instant focus/state feedback                                         |

---

## 4. Scroll Smoothing (Lenis) Integration Rules

When enabled in Phase E4 (desktop non-touch storefront routes only):

1. Single instance inside `SmoothScrollProvider` in `apps/storefront` (never mounted in `/checkout`, `/account`, `(auth)`, or `/admin`).
2. Synchronized strictly to GSAP:
   ```ts
   lenis.on("scroll", ScrollTrigger.update);
   gsap.ticker.add((time) => lenis.raf(time * 1000));
   gsap.ticker.lagSmoothing(0);
   ```
3. Automatic pause/resume hooks (`lenis.stop()` / `lenis.start()`) whenever Cart Drawer, Filter Sheet, Size Guide Modal, Mobile Menu, or Lightbox opens.
4. Full teardown on route navigation to checkout/auth or unmount.
5. `prefers-reduced-motion: reduce` or coarse pointer (`(pointer: coarse)`) **skips Lenis initialization entirely**.

---

## 5. React & Accessibility Implementation Guardrails

- Wrap storefront root with `<MotionConfig reducedMotion="user">` (for Motion) AND a shared `MotionPreferencesProvider` exposing `{ reducedMotion, capabilityTier, isLowPower, saveData }`.
- Never trap initial hero visibility at `opacity: 0` waiting for JS hydration — SSR must render **visible, readable content** on frame 1 (use subtle CSS/mount keyframes or animate from visible state only when JS confirms enhancement, preventing blank-screen flash if JS stalls).
- Every ScrollTrigger calls `ScrollTrigger.refresh()` safely when dynamic media/fonts finish loading and reverts cleanly inside `useGSAP()`.
- Avoid `will-change: transform` globally — apply only during active tween/drag and clear afterward to protect mobile GPU memory.
- Provide explicit `?motion=reduced` QA query/flag support in dev/staging for Playwright visual regression and accessibility testing.

---

## 6. Motion Verification Checklist (Per Experience PR)

- [ ] Tested with OS/browser `prefers-reduced-motion: reduce` enabled
- [ ] Tested rapid route navigation (`/` → `/collections/*` → `/products/*` → back) — zero orphaned ScrollTriggers or memory leaks
- [ ] Verified Chrome DevTools Performance trace: zero forced synchronous layouts / layout thrashing during scroll
- [ ] Verified modal/drawer scroll lock works cleanly with Lenis active
- [ ] Verified `/checkout` mounts zero GSAP ScrollTrigger/Lenis/Three.js code
