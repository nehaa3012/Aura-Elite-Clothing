# Aura Elite Clothing — Media & 3D Asset Pipeline

> **Status:** Proposed Architecture (Phase E0 — Extends Phase 3 Media Design; Governed by proposed ADR-015, ADR-017)  
> **Core Principle:** 3D and motion media are **progressive, optional enhancements**. A product can always be published and purchased with standard 2D editorial photography alone.

---

## 1. Asset Production Pipelines (Source → CDN)

```mermaid
flowchart LR
    subgraph Sources["Creation Paths"]
        CLO["Path A: CLO 3D / Marvelous Designer<br/>(True garment drape &amp; pattern)"]
        AI["Path B: Meshy / Tripo AI 3D<br/>(Concept / base mesh only)"]
        PHOTO["Path C: Studio 360° Turntable<br/>&amp; Higgsfield Editorial Video"]
    end

    CLO --> BL["Blender Refinement<br/>(Retopo, UV unwrap, pivot, PBR maps)"]
    AI -->|"Mandatory QA — never ship raw!"| BL
    BL --> OPT["Optimization CLI<br/>(gltf-transform: Weld, Simplify,<br/>Meshopt/Draco, KTX2/WebP)"]
    OPT --> POSTER["Render Mandatory Static Poster<br/>(3:4 transparent/ivory AVIF/WebP)"]
    PHOTO --> TRANS["Transcode &amp; Slice<br/>(AVIF/WebP frames + MP4/WebM + Poster)"]

    POSTER & OPT & TRANS --> UP["Admin Presigned Upload<br/>(S3 / Cloudflare R2 / MinIO)"]
    UP --> WK["Worker Validation (apps/worker)<br/>(Magic bytes, glTF chunk check,<br/>tri/size cap, EXIF strip, checksum)"]
    WK -->|"PASS -> READY"| CDN["Immutable CDN Delivery<br/>(Cache-Control: 1y immutable)"]
    WK -->|"FAIL -> REJECTED"| ERR["Admin Actionable Error + Cleanup"]
```

### Path Guidelines

- **Path A — CLO 3D / Marvelous Designer → Blender (Gold Standard for Hero SKUs):** Authentic fabric drape, real seams, collars, and pattern proportions. Export `.obj`/`.fbx` or `.glb` with clean UVs into Blender for decimation and PBR baking.
- **Path B — AI 3D Generation (Meshy / Tripo):** Useful for rapid prototyping or rigid accessories (buttons, hangers, sunglasses, packaging). **AI-generated garment meshes must never ship unedited to production** — always inspect/retopologize in Blender, fix interior shells, rebuild UVs, and author authentic fabric normal/roughness/sheen maps.
- **Path C — Studio 360° Photography / Higgsfield Editorial Video:** Fast path for broad catalog coverage (24–36 frame turntable at uniform lighting on studio backdrop + poster image). Note: Higgsfield/AI editorial videos must match actual garment fit/color accurately to avoid misleading shoppers and driving returns!

---

## 2. GLB Technical Export & Optimization Specification

Every `.glb` uploaded for Aura Elite Clothing must comply with these invariants:

| Property                       | Hero PDP (`LOD: HERO`)                                | Interactive Rack (`LOD: STANDARD`)             | Mobile Fallback (`LOD: MOBILE`) |
| :----------------------------- | :---------------------------------------------------- | :--------------------------------------------- | :------------------------------ |
| **Format**                     | glTF 2.0 Binary (`.glb`)                              | glTF 2.0 Binary (`.glb`)                       | glTF 2.0 Binary (`.glb`)        |
| **Max File Size (compressed)** | `≤ 3.5 MB` (target `≤ 2.0 MB`)                        | `≤ 1.2 MB` (target `≤ 700 KB`)                 | `≤ 1.5 MB` (target `≤ 900 KB`)  |
| **Triangle Budget**            | `≤ 60,000 tris`                                       | `≤ 20,000 tris`                                | `≤ 25,000 tris`                 |
| **Max Texture Resolution**     | `2048 × 2048` (key fabric)                            | `1024 × 1024`                                  | `1024 × 1024`                   |
| **Geometry Compression**       | Meshopt (`EXT_meshopt_compression`) or Draco          | Meshopt or Draco                               | Meshopt or Draco                |
| **Texture Format**             | KTX2 (`ETC1S`/`UASTC`) or WebP (`EXT_texture_webp`)   | KTX2 / WebP                                    | KTX2 / WebP                     |
| **Units & Scale**              | `1 unit = 1 meter`, Y-up                              | `1 unit = 1 meter`, Y-up                       | `1 unit = 1 meter`, Y-up        |
| **Pivot Origin `(0,0,0)`**     | Center of bounding box base                           | **Hanger hook rail contact point**             | Matches parent role             |
| **Material Count**             | `≤ 4` materials / garment                             | `≤ 2` materials (fabric + hardware)            | `≤ 3` materials                 |
| **PBR Extensions**             | `KHR_materials_sheen` (silk/linen/velvet), ORM packed | BaseColor + Normal + Roughness                 | ORM packed                      |
| **Named Material Contract**    | `fabric_primary`, `fabric_trim`, `hardware_metal`     | `fabric_primary`, `hanger_body`, `hanger_hook` | `fabric_primary`                |

> **Why Named Materials?** Naming the main cloth mesh material `fabric_primary` lets the React Three Fiber viewer perform instant, zero-reload **colourway switching** across variants while keeping buttons, collars, zippers, and brushed-brass hooks untouched.

### Recommended CLI Optimization Step (Build-Time / Pre-Upload Tooling)

Artists / asset engineers run `@gltf-transform/cli` before uploading (kept outside runtime server dependencies):

```bash
gltf-transform optimize input.glb output.glb \
  --compress meshopt \
  --texture-compress webp \
  --texture-size 1024
```

_(Note: final codec choice — Meshopt vs. Draco vs. KTX2 — is benchmarked in **Phase E1** on mobile Safari & Android Chrome before locking in ADR-017.)_

---

## 3. Phase 3 Schema Evolution (Backward-Compatible Extension)

### Critical Gap Found in Existing `DATABASE_DESIGN.md`

Currently `product_images` supports only `media_type ENUM(IMAGE, VIDEO)` and binds to `product_id` + nullable `variant_id`. That causes two problems for 3D garments:

1. **No 3D/360° metadata:** Cannot track `GLB_MODEL`, `TURNTABLE_360`, `POSTER`, `TEXTURE`, triangle counts, compression codecs, bounding boxes, hanger pivots, or mandatory fallback poster links.
2. **Duplicate uploads per size:** In apparel, sizes (`XS`, `S`, `M`, `L`, `XL`) of the **same color** share identical photos, 360° sequences, and 3D models. Tying media only to `variant_id` forces 5× duplicate uploads/bindings.

### Proposed Schema for Phase 3 (`media_assets` + `product_media`)

_(To be implemented in Phase 3 migration alongside Catalog tables — Phase 1 & 2 schema stays untouched.)_

| Table               | Key Columns & Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`media_assets`**  | `id UUID PK`, `storage_key TEXT UQ`, `cdn_url TEXT`, `checksum_sha256 CHAR(64)`, `asset_version INT DEFAULT 1`, `asset_type ENUM(IMAGE, VIDEO, GLB_MODEL, USDZ_MODEL, SEQUENCE_MANIFEST, TEXTURE_MAP, ENVIRONMENT_HDR)`, `mime_type VARCHAR(100)`, `size_bytes BIGINT`, `width INT NULL`, `height INT NULL`, `dominant_color CHAR(7) NULL`, `alt_text VARCHAR(255) NULL`, `poster_asset_id UUID NULL FK(media_assets)`, `lod_tier ENUM(HERO, STANDARD, MOBILE) NULL`, `compression_codec VARCHAR(32) NULL`, `triangle_count INT NULL`, `texture_max_dim INT NULL`, `metadata_json JSONB NULL` _(boundingBox, cameraPreset, hangerOffset, frameCount, fps, swatchColorHex)_, `validation_status ENUM(PENDING, READY, REJECTED)`, `validation_error TEXT NULL`, `created_at`, `updated_at` |
| **`product_media`** | `id UUID PK`, `product_id UUID FK(products)`, `color_attribute_value_id UUID NULL FK(attribute_values)` _(shares images/3D across all sizes of a color!)_, `variant_id UUID NULL FK(product_variants)` _(optional SKU-specific override)_, `media_asset_id UUID FK(media_assets)`, `role ENUM(GALLERY_PRIMARY, GALLERY_SECONDARY, HOVER_ALT, RACK_THUMBNAIL, HERO_3D, TURNTABLE_360, POSTER_FALLBACK, LOOKBOOK_VIDEO, SWATCH_TEXTURE, FABRIC_MACRO)`, `is_primary BOOLEAN DEFAULT false`, `sort_order INT DEFAULT 0`, `created_at`                                                                                                                                                                                                                                                       |

### Key Database Constraints & Rules

- `CHECK (size_bytes > 0)` and `CHECK (triangle_count IS NULL OR triangle_count >= 0)`.
- `UQ(checksum_sha256, asset_type, lod_tier)` (optional soft-dedup check in service layer).
- **Mandatory Poster Rule:** Application publish/validation gate blocks any `GLB_MODEL` or `VIDEO` from transitioning to usable storefront state unless `poster_asset_id` references a `READY` `IMAGE` asset.
- **Product Publish Completeness Gate (Unchanged Commerce Safety):** Publishing a product requires ≥ 1 `READY` standard 2D `IMAGE` (`GALLERY_PRIMARY`), active SKU, price, category, HSN/origin compliance fields. **3D / 360° assets are strictly optional enhancements.**
- **Color-Scoped Resolution Precedence:** When resolving media for `(productId, selectedColorValueId, selectedVariantId)`:
  1. Exact `variant_id` match
  2. `color_attribute_value_id` match (covers XS–XXL automatically!)
  3. Product-level default (`variant_id IS NULL AND color_attribute_value_id IS NULL`)

### CMS `homepage_sections` Enum Extension (Phase 4 / E4)

Extend existing proposed `homepage_sections.section_type` enum in `docs/DATABASE_DESIGN.md` with:

- `CINEMATIC_HERO`
- `INTERACTIVE_RACK`
- `LOOKBOOK_REEL`
- `FABRIC_STORY`
- `SHOP_THE_LOOK`
  _(Plus `config_json` Zod validation schemas in `packages/contracts` for each section type, including fallback static mode toggle and featured collection/product IDs.)_

---

## 4. Upload Security & Worker Validation (`apps/worker`)

Updates required to `docs/SECURITY.md` upload rules in Phase 3:

| Asset Type                 | Allowed MIME                                          |                           Max Size                           | Worker Magic-Bytes / Structural Validation                                                                                                                                                                                                                                    |
| :------------------------- | :---------------------------------------------------- | :----------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standard Image             | `image/jpeg`, `image/png`, `image/webp`, `image/avif` |                           `10 MB`                            | Magic-bytes match, max pixel dims, strip EXIF GPS, extract width/height/dominant color                                                                                                                                                                                        |
| Editorial Video            | `video/mp4`, `video/webm`                             |                           `30 MB`                            | Container header check, duration/resolution bounds, verify poster attached                                                                                                                                                                                                    |
| **3D Garment Model**       | `model/gltf-binary` (`.glb`)                          | `10 MB` _(raw upload cap; budgets below enforced per role!)_ | Header magic **`0x46546C67` (`"glTF"`)**, version === `2`, declared byte length matches file size, parse JSON chunk safely (no external URI refs allowed — must be self-contained binary!), check `triangle_count` & texture dims, reject embedded scripts/unknown extensions |
| **360° Manifest**          | `application/json`                                    |                           `64 KB`                            | Strict Zod `.strict()` schema: all frame keys must point to `READY` `IMAGE` assets under same product prefix, frame count `12–72`                                                                                                                                             |
| **iOS AR _(Post-Launch)_** | `model/vnd.usdz+zip` (`.usdz`)                        |                           `15 MB`                            | ZIP signature check + entry path traversal block (Phase E7 only)                                                                                                                                                                                                              |
| **SVG / HTML**             | **BANNED**                                            |                             `0`                              | Never allowed via user/admin upload (prevents stored XSS)                                                                                                                                                                                                                     |

**Presigned Upload Hardening:**

- TTL ≤ 5 minutes; exact `Content-Type` and `Content-Length` bounds signed into PUT policy.
- Upload lands in `uploads/pending/{uuid}`; **only** after worker validation succeeds is it promoted/marked `READY` at immutable path:
  `media/{productId}/{role}/{sha256_12}.{ext}`
- Rejected assets are deleted asynchronously by the worker cleanup job.
- Return evidence photos remain in a **separate private bucket** (never on public CDN).

---

## 5. CDN Delivery, Caching & CORS

- **Immutable Headers:** `Cache-Control: public, max-age=31536000, immutable` on all content-addressed (`sha256_12`) media URLs.
- **Brotli / Gzip:** Ensure Cloudflare R2 / CDN serves `.glb` (especially uncompressed/Meshopt JSON chunks) and `.wasm` decoders with Brotli compression.
- **HTTP Range & CORS:** Configure exact `Access-Control-Allow-Origin` allowlist (`STOREFRONT_URL`, `ADMIN_URL`, local dev ports) on the media bucket so WebGL `TextureLoader` / `GLTFLoader` never hit tainted-canvas CORS errors.
- **Local Dev:** Reuse existing Docker Compose **MinIO** service (`:9000` / `:9001`) behind the `StorageProvider` interface (zero AWS/R2 account required for Phase 3 dev).
