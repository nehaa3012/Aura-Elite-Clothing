# Aura Elite Clothing — Creative Direction & Homepage Concept Exploration

> **Status:** **Decision Updated 21 Dec 2026** — Primary direction locked to **Concept A — Obsidian Cinema (Chiaroscuro Flagship)** paired with a luminous Bone studio stage (`#F4F2ED` / `#F0ECE4`) for the Interactive Rail, PLP, PDP, and Calm Mode Checkout (see [CREATIVE_RESET_REVIEW.md](CREATIVE_RESET_REVIEW.md)).  
> **Scope:** Customer Storefront (`apps/storefront`). Admin Dashboard (`apps/admin`) remains strictly high-density operational UI.  
> **Core Principle:** Quiet architectural luxury paired with tactile, cinematic craft — never a generic template, never decoration for its own sake.

---

## 1. Brand Experience Thesis

Aura Elite Clothing is an Indian modern luxury D2C fashion house. The digital flagship should feel like **stepping into an unhurried flagship atelier** rather than browsing a crowded discount marketplace:

- **Atmosphere:** Warm ivory limestone (`#F7F5F0`), deep obsidian ink (`#111111`), restrained brushed brass/muted gold accents (`#B69A68` for rules/hardware only), and directional gallery lighting.
- **Tactility:** Fabric weight (GSM), weave grain, drape, seams, and silhouette are the heroes — digital motion mirrors **silk inertia, tailored wool structure, and physical brass hangers gliding along a rail**.
- **Clarity:** High-fashion restraint must never sacrifice conversion. Every garment remains discoverable, readable, size-selectable, and purchasable in ≤ 2 interactions — **with or without WebGL**.

### Hard Creative Anti-Patterns (Banned)

| Anti-Pattern                                                           | Why It Breaks Luxury Feel                                    |
| :--------------------------------------------------------------------- | :----------------------------------------------------------- |
| Neon gradients / glowing orbs                                          | Feels like a SaaS landing page or generic AI output          |
| Glassmorphism cards (`backdrop-blur` soup)                             | Reduces editorial sharpness and contrast                     |
| Oversized pill buttons & rounded-2xl card grids                        | Undermines sharp architectural fashion geometry              |
| Stacked product badges (`HOT`, `NEW`, `-40%`, `TRENDING`)              | Creates marketplace clutter (max **1** understated label)    |
| Floating 3D shapes with no garment meaning                             | Wastes GPU/bandwidth without elevating product understanding |
| Auto-playing loud audio or blocking intro preloaders                   | Hurts LCP, accessibility, and mobile shopper patience        |
| Scroll-jacking that fights touch/trackpad physics                      | Causes nausea and frustrates shopping intent                 |
| Generic cliché copy (_"Elevate your wardrobe with timeless elegance"_) | Signals template/AI copywriting                              |

---

## 2. Signature Experience Pillars

1. **Cinematic Scroll-Driven Hero:** Immediate SSR static editorial frame (`LCP ≤ 2.5s`) gracefully enhanced on scroll with subtle camera/depth reveal, masked `Cormorant Garamond` headline choreography, and a clear single shoppable CTA.
2. **Interactive Clothing Rack:** The signature differentiator — garments suspended on sculptural obsidian/brushed-brass hangers along a horizontal rail. Users drag, wheel, use arrow keys, or swipe to traverse garments; hangers respond with damped pendulum sway; selecting lifts a garment forward for colourway preview, fabric specs, Quick Add, or PDP transition.
3. **360° Garment Inspection:** Real-time PBR fabric viewer (GLB via R3F) with fallback to crisp 360° studio image-sequence scrubbing, and instant fallback to a high-res editorial gallery when unavailable.
4. **Tactile Colour Switching:** Instant material/albedo/texture swap in 3D or crossfaded studio photography when clicking colour swatches — never reloading the page or resetting scroll.
5. **Choreographed Commerce Feedback:** Shared-element/Flip **fly-to-cart** arc, refined slide-over bag drawer, and a deliberately calm, zero-3D checkout flow.

---

## 3. Six Distinct Homepage Visual Concepts

All six concepts use the same backend CMS (`homepage_sections`) and catalog APIs — zero hardcoded categories or SKUs.

### Concept 1 — **The Atelier Rail** _(Recommended Primary Direction)_

- **Narrative Arc:** Opens with a serene full-bleed campaign hero frame (tall editorial photography + refined serif title + single quiet CTA). On scroll, the frame draws back into an architectural gallery housing the **signature interactive horizontal clothing rack** spanning curated seasonal looks on animated hangers. Below: asymmetric 2-column editorial story pair, macro fabric craft band (GSM/weave), curated collection grid, and obsidian footer.
- **Signature Interaction:** Hanger rail scrub + damped pendulum swing + pull-forward garment inspection card with live colourway swatch switching.
- **3D Footprint:** Medium (1 hero rack canvas mounted on intersection + optional lightweight hero accent; static horizontal rack strip fallback on low-tier/reduced motion).
- **Shoppability:** Very High — garments on the rack expose title, price, swatches, and Quick Add directly without trapping users inside a full-screen 3D game.

### Concept 2 — **Cinema Lookbook Monograph**

- **Narrative Arc:** Full-viewport vertical editorial chapters resembling a printed fashion issue blended with cinema film stills. Scroll scrubs subtle frame-to-frame depth, masked serif captions, and timed look transitions (`01 / 06`). Products surface inside subtle hairline drawer strips pinned to the bottom edge of each chapter.
- **Signature Interaction:** Scroll-driven 35mm-style image/video sequence reveals + seamless wipe transitions between campaign chapters and PDP.
- **3D Footprint:** Low–Medium (primarily curated video/image sequences + optional 3D viewer on PDP).
- **Shoppability:** Medium — extremely poetic, but requires scrolling past full-bleed chapters to compare multiple SKUs side by side.

### Concept 3 — **Sculptural Showroom (3D Pedestal Gallery)**

- **Narrative Arc:** Minimal warm-limestone digital gallery where 3–5 hero garments stand on architectural plinths. As the user scrolls or selects a look, the camera glides smoothly along a dolly path between plinths while directional gallery light tracks subtly across fabric textures.
- **Signature Interaction:** Guided 3D camera choreography between garment pedestals with live orbit/inspect toggle.
- **3D Footprint:** High (full-scene PBR lighting, soft contact shadows, high GPU/VRAM demand).
- **Shoppability:** Medium–Low on mobile — visually striking on desktop GPUs, but slower to load and heavier to browse on mid-range Indian Android devices over 4G.

### Concept 4 — **Split Editorial / Brutalist Index**

- **Narrative Arc:** Asymmetric 50/50 split on desktop (sticky left editorial index with oversized chapter numbers, category navigation, live hover preview; right scrolling stack of ultra-sharp `3:4` studio look plates and micro fabric swatch blocks). Zero clutter, surgical alignment.
- **Signature Interaction:** Hovering an editorial index row morphs/reveals a micro 3D fabric swatch card or crisp studio image plate with silky GSAP transitions.
- **3D Footprint:** Low (micro swatches / PDP 3D viewer).
- **Shoppability:** Very High — blazing fast LCP, instant scannability, outstanding conversion clarity, though less immediately iconic/theatrical than the animated clothing rack.

### Concept 5 — **Tailor's Cutting Table (Material-First)**

- **Narrative Arc:** Begins overhead at macro scale looking at raw Indian cotton/linen/silk weave texture with subtle directional light relief. Scroll pulls back across tailor chalk lines, garment pattern blocks, seam details, and transitions smoothly into finished garments ready to wear.
- **Signature Interaction:** Macro-to-macro zoom storytelling exposing GSM, fiber origin, stitching density, and wash-care craftsmanship.
- **3D Footprint:** Medium (displacement/normal-mapped fabric shaders + image transitions).
- **Shoppability:** Medium — phenomenal for brand storytelling and justifying luxury pricing, but needs a tighter commerce bridge below the fold to prevent browsing friction.

### Concept 6 — **Runway Sequence (Temporal Narrative)**

- **Narrative Arc:** Dark obsidian atmospheric header fading into ivory studio floors. Sequential numbered looks (`LOOK 01` → `LOOK 08`) step forward along a vertical perspective track synced to scroll progress, paired with a compact look-picker rail and multi-item _"Shop This Look"_ drawer.
- **Signature Interaction:** Perspective runway progression + instant outfit breakdown drawer with individual size selectors and multi-SKU Add-to-Bag.
- **3D Footprint:** Low–Medium (GSAP perspective transforms + optional 3D hero looks/turntables).
- **Shoppability:** High — naturally drives higher AOV through complete-look bundling; slightly darker/more theatrical mood than everyday quiet luxury.

---

## 4. Concept Comparison Matrix

Scores are out of **5** (5 = strongest fit / lowest risk).

| Criterion                                 | 1. Atelier Rail | 2. Cinema Lookbook | 3. Sculptural Showroom | 4. Split Index | 5. Cutting Table | 6. Runway Sequence |
| :---------------------------------------- | :-------------: | :----------------: | :--------------------: | :------------: | :--------------: | :----------------: |
| **Brand Identity (Quiet Luxury)**         |      **5**      |       **5**        |           4            |       4        |      **5**       |         4          |
| **Originality & Memorability**            |      **5**      |         4          |         **5**          |       3        |        4         |         4          |
| **Usability / Shoppability**              |      **5**      |         3          |           2            |     **5**      |        3         |         4          |
| **Mobile Experience (390×844)**           |      **4**      |         4          |           2            |     **5**      |        4         |         4          |
| **Technical Feasibility (R3F + Next 16)** |      **4**      |         4          |           2            |     **5**      |        4         |         4          |
| **Asset Production Cost Efficiency**      |        4        |         4          |           2            |     **5**      |        3         |         4          |
| **Performance / 4G India Budget**         |      **4**      |         3          |           1            |     **5**      |        4         |         4          |
| **Direct Hit on Required Features**       |      **5**      |         3          |           4            |       3        |        3         |         4          |
| **Total (out of 40)**                     |     **36**      |       **30**       |         **22**         |     **35**     |      **30**      |       **32**       |

---

## 5. Recommended Direction & Synthesis

**Primary Recommendation: Concept 1 — _The Atelier Rail_, enriched with selective details from Concepts 4 & 5.**

1. **Above the Fold:** Clean SSR editorial hero (ivory/obsidian contrast, `Cormorant Garamond` serif display, zero blocking loader, fast LCP image) with subtle scroll-scrubbed reveal.
2. **Signature Centerpiece:** **Interactive Clothing Rack** (Concept 1) — directly fulfills the hero requirement, unmistakably fashion-native, scannable, mobile-swipeable, and degrades cleanly to a precision horizontal look rail without WebGL.
3. **Mid-Page Editorial Rhythm:** One **Material Craft band** (borrowed from Concept 5) showcasing GSM/fabric weave macros + one **Asymmetric Look Index / Shop-the-Look grid** (borrowed from Concept 4/6) for rapid catalog exploration.
4. **PDP & Collection Excellence:** **360° Garment Viewer** (GLB → 360° image sequence → static gallery fallback) with real-time colour swatch switching and quiet editorial typography.
5. **Why Not Concept 3 (Full 3D Showroom) at Launch?** Full architectural 3D rooms demand heavy GLB scenes, baked lightmaps, high VRAM, and fragile mobile camera UX — risking Lighthouse scores and conversion on mid-range Android devices. It can be explored post-launch (Phase E7) as a limited capsule microsite.

---

## 6. Approved Direction: Full-Site Multi-Concept Allocation Map

**Approved 20 Dec 2026:** **Concept 1 (_The Atelier Rail_)** is the primary Homepage flagship experience, and **each of the other five concepts is placed purposefully where it fits best across the overall website** — keeping every page cohesive, fast, and within `PERFORMANCE_BUDGET.md`:

| Concept                                        | Website Home                                              | Role & Experience                                                                                                             | Delivery Phase |
| :--------------------------------------------- | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- | :------------: |
| **1. The Atelier Rail**                        | **Homepage (`/`)**                                        | Flagship centerpiece — SSR editorial hero + interactive hanging-garment rack with pendulum sway & live colourway switching    |  E1 → E5 (P4)  |
| **2. Cinema Lookbook Monograph**               | **`/lookbook` & Collection Hero (`/collections/[slug]`)** | Scroll-scrubbed editorial campaign chapters, 35mm-feel stills/video loops, masked serif captions & pinned shop strips         |    E4 (P4)     |
| **3. Sculptural Showroom (3D Plinth Gallery)** | **`/showroom` (Limited Capsule Drop)**                    | Optional museum-plinth 3D gallery for flagship capsules (`HIGH` desktop tier; automatic 2D editorial grid on mobile/low-tier) |    E7 (P11)    |
| **4. Split Editorial / Brutalist Index**       | **`/collections` Directory & Mega Menu**                  | Ultra-fast sticky index on left + crisp `3:4` hover-preview look plates on right for high-speed browsing & discovery          |    E4 (P4)     |
| **5. Tailor's Cutting Table**                  | **Homepage Material Band, PDP Fabric Section & `/craft`** | Macro weave/GSM storytelling, directional fabric relief, fiber origin, stitching & wash-care craft narrative                  |   E4–E5 (P4)   |
| **6. Runway Sequence**                         | **`/runway` (Shop the Look) & Seasonal Drop Pages**       | Numbered vertical look progression (`LOOK 01 → 08`) with multi-SKU _"Shop This Look"_ drawer to drive AOV                     | E4–E6 (P4–P5)  |

_(Note: `/checkout`, `/login`, `/account`, and `apps/admin` stay in strict **Calm / Operational Mode** — zero 3D, zero ScrollTrigger, zero Lenis.)_

### Remaining Business / Asset Gate

1. **Hero Asset Strategy:** Confirm initial 6–10 hero SKUs (CLO 3D/Blender GLBs vs. studio 360° photography sequences vs. hybrid). For **E1**, start with a local Blender-authored placeholder garment mesh at **$0 paid credits**.
2. **Mood Default:** Ivory-first warm gallery (`#F7F5F0` canvas, `#111111` ink) across main storefront; dark espresso/obsidian (`#1A1715` / `#111111`) reserved for `/runway` and evening drops.
3. **Paid Credit Approval:** Any external paid credits (Meshy, Higgsfield, Spline Pro exports) remain gated on explicit approval.

> _Open business dependency:_ Brand photography, domain, support email, and social handles remain tracked under **BD-08** in `docs/PRD.md`.
