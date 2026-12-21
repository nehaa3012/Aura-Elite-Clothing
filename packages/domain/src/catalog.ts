import { createHash } from "node:crypto";

export type MediaAssetType =
  | "IMAGE"
  | "VIDEO"
  | "GLB_MODEL"
  | "USDZ_MODEL"
  | "SEQUENCE_MANIFEST"
  | "TEXTURE_MAP"
  | "ENVIRONMENT_HDR";

export type MediaValidationStatus = "PENDING" | "PROCESSING" | "READY" | "REJECTED";

export type MediaLodTier = "HERO" | "STANDARD" | "MOBILE";

export type ProductMediaRole =
  | "GALLERY_PRIMARY"
  | "GALLERY_SECONDARY"
  | "HOVER_ALT"
  | "RACK_THUMBNAIL"
  | "HERO_3D"
  | "TURNTABLE_360"
  | "POSTER_FALLBACK"
  | "LOOKBOOK_VIDEO"
  | "SWATCH_TEXTURE"
  | "FABRIC_MACRO";

export const PRODUCT_MEDIA_ROLES: readonly ProductMediaRole[] = [
  "GALLERY_PRIMARY",
  "GALLERY_SECONDARY",
  "HOVER_ALT",
  "RACK_THUMBNAIL",
  "HERO_3D",
  "TURNTABLE_360",
  "POSTER_FALLBACK",
  "LOOKBOOK_VIDEO",
  "SWATCH_TEXTURE",
  "FABRIC_MACRO",
] as const;

export interface AttributeValuePair {
  readonly attributeId: string;
  readonly attributeValueId: string;
}

function compareLex(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

/**
 * Computes a deterministic lowercase 64-char SHA-256 hex digest for a variant's
 * attribute-value pairs, independent of input order.
 *
 * Rejects empty combinations, blank IDs, or duplicate `attributeId`s.
 */
export function computeCombinationHash(pairs: ReadonlyArray<AttributeValuePair>): string {
  if (pairs.length === 0) {
    throw new Error("Variant combination must include at least one attribute pair");
  }

  const seenAttributeIds = new Set<string>();
  const normalized: Array<{ attributeId: string; attributeValueId: string }> = [];

  for (const pair of pairs) {
    const attributeId = pair.attributeId.trim().toLowerCase();
    const attributeValueId = pair.attributeValueId.trim().toLowerCase();

    if (attributeId.length === 0 || attributeValueId.length === 0) {
      throw new Error("Variant attributeId and attributeValueId must be non-empty");
    }

    if (seenAttributeIds.has(attributeId)) {
      throw new Error(`Duplicate attributeId in variant combination: ${attributeId}`);
    }
    seenAttributeIds.add(attributeId);
    normalized.push({ attributeId, attributeValueId });
  }

  normalized.sort((a, b) => {
    const byAttr = compareLex(a.attributeId, b.attributeId);
    return byAttr !== 0 ? byAttr : compareLex(a.attributeValueId, b.attributeValueId);
  });

  const canonical = JSON.stringify(
    normalized.map((item) => [item.attributeId, item.attributeValueId]),
  );

  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Converts arbitrary text into a lowercase ASCII kebab-case slug,
 * collapsing repeated separators and trimming leading/trailing hyphens.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2018\u2019`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface PublishCompletenessVariant {
  readonly isActive: boolean;
  readonly sku: string | null | undefined;
  readonly mrpPaise: number;
  readonly sellingPricePaise: number;
}

export interface PublishCompletenessMedia {
  readonly role: ProductMediaRole;
  readonly assetType: MediaAssetType;
  readonly validationStatus: MediaValidationStatus;
}

export interface PublishCompletenessInput {
  readonly hsnCode?: string | null;
  readonly countryOfOrigin?: string | null;
  readonly genericName?: string | null;
  readonly manufacturerDetails?: string | null;
  readonly netQuantity?: string | null;
  readonly categoryCount?: number;
  readonly categoryIds?: ReadonlyArray<string>;
  readonly variants: ReadonlyArray<PublishCompletenessVariant>;
  readonly media: ReadonlyArray<PublishCompletenessMedia>;
}

export interface PublishCompletenessResult {
  readonly ok: boolean;
  readonly missing: readonly string[];
}

function hasNonEmptyText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidActiveVariant(variant: PublishCompletenessVariant): boolean {
  if (!variant.isActive) {
    return false;
  }
  if (!hasNonEmptyText(variant.sku)) {
    return false;
  }
  if (!Number.isSafeInteger(variant.mrpPaise) || !Number.isSafeInteger(variant.sellingPricePaise)) {
    return false;
  }
  return variant.sellingPricePaise >= 0 && variant.sellingPricePaise <= variant.mrpPaise;
}

/**
 * Evaluates whether a product meets all commerce, inventory-SKU, category,
 * compliance, and 2D image prerequisites for publishing.
 *
 * 3D models, 360° manifests, and videos are strictly optional.
 */
export function checkPublishCompleteness(
  input: PublishCompletenessInput,
): PublishCompletenessResult {
  const missing: string[] = [];

  const hasReadyGalleryPrimaryImage = input.media.some(
    (item) =>
      item.role === "GALLERY_PRIMARY" &&
      item.assetType === "IMAGE" &&
      item.validationStatus === "READY",
  );
  if (!hasReadyGalleryPrimaryImage) {
    missing.push("galleryPrimaryImage");
  }

  const activeVariants = input.variants.filter((variant) => variant.isActive);
  const hasValidActiveVariant =
    activeVariants.length > 0 && activeVariants.every(isValidActiveVariant);
  if (!hasValidActiveVariant) {
    missing.push("activeVariant");
  }

  const hasCategory =
    input.categoryCount !== undefined
      ? Number.isSafeInteger(input.categoryCount) && input.categoryCount > 0
      : (input.categoryIds?.length ?? 0) > 0;
  if (!hasCategory) {
    missing.push("category");
  }

  const complianceFields = [
    ["hsnCode", input.hsnCode],
    ["countryOfOrigin", input.countryOfOrigin],
    ["genericName", input.genericName],
    ["manufacturerDetails", input.manufacturerDetails],
    ["netQuantity", input.netQuantity],
  ] as const;

  for (const [fieldName, value] of complianceFields) {
    if (!hasNonEmptyText(value)) {
      missing.push(fieldName);
    }
  }

  return {
    ok: missing.length === 0,
    missing,
  };
}

export type MediaResolutionScope = "VARIANT" | "COLOR" | "PRODUCT_DEFAULT";

export interface ColorScopedMediaRow {
  readonly id: string;
  readonly mediaAssetId: string;
  readonly role: ProductMediaRole;
  readonly colorAttributeValueId: string | null;
  readonly variantId: string | null;
  readonly isPrimary: boolean;
  readonly sortOrder: number;
  readonly assetType: MediaAssetType;
  readonly validationStatus: MediaValidationStatus;
  readonly storageKey?: string;
  readonly cdnUrl?: string | null;
  readonly mimeType?: string;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly dominantColor?: string | null;
  readonly altText?: string | null;
  readonly posterAssetId?: string | null;
  readonly posterStatus?: MediaValidationStatus | null;
  readonly lodTier?: MediaLodTier | null;
  readonly metadataJson?: Record<string, unknown> | null;
}

export interface ResolveColorScopedMediaOptions {
  readonly colorAttributeValueId?: string | null;
  readonly variantId?: string | null;
}

export interface ResolvedMediaItem {
  readonly id: string;
  readonly mediaAssetId: string;
  readonly role: ProductMediaRole;
  readonly resolvedFrom: MediaResolutionScope;
  readonly colorAttributeValueId: string | null;
  readonly variantId: string | null;
  readonly isPrimary: boolean;
  readonly sortOrder: number;
  readonly assetType: MediaAssetType;
  readonly validationStatus: "READY";
  readonly storageKey?: string;
  readonly cdnUrl?: string | null;
  readonly mimeType?: string;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly dominantColor?: string | null;
  readonly altText?: string | null;
  readonly posterAssetId?: string | null;
  readonly lodTier?: MediaLodTier | null;
  readonly metadataJson?: Record<string, unknown> | null;
}

export interface ResolvedMediaBundle {
  readonly byRole: Readonly<Record<ProductMediaRole, readonly ResolvedMediaItem[]>>;
  readonly items: readonly ResolvedMediaItem[];
  readonly galleryPrimary: ResolvedMediaItem | null;
  readonly gallerySecondary: readonly ResolvedMediaItem[];
  readonly hoverAlt: ResolvedMediaItem | null;
  readonly rackThumbnail: ResolvedMediaItem | null;
  readonly hero3d: ResolvedMediaItem | null;
  readonly turntable360: ResolvedMediaItem | null;
  readonly posterFallback: ResolvedMediaItem | null;
  readonly lookbookVideo: ResolvedMediaItem | null;
  readonly swatchTexture: ResolvedMediaItem | null;
  readonly fabricMacro: readonly ResolvedMediaItem[];
}

interface AssetLookupEntry {
  readonly assetType: MediaAssetType;
  readonly validationStatus: MediaValidationStatus;
}

function hasReadyPoster(
  row: ColorScopedMediaRow,
  assetLookup: ReadonlyMap<string, AssetLookupEntry>,
): boolean {
  if (row.assetType !== "GLB_MODEL" && row.assetType !== "VIDEO") {
    return true;
  }
  const posterAssetId = row.posterAssetId;
  if (typeof posterAssetId !== "string" || posterAssetId.trim().length === 0) {
    return false;
  }
  if (row.posterStatus !== undefined && row.posterStatus !== null) {
    return row.posterStatus === "READY";
  }
  const poster = assetLookup.get(posterAssetId);
  return (
    poster !== undefined && poster.validationStatus === "READY" && poster.assetType === "IMAGE"
  );
}

function matchScope(
  row: ColorScopedMediaRow,
  options: ResolveColorScopedMediaOptions,
): MediaResolutionScope | null {
  const targetVariantId = options.variantId ?? null;
  const targetColorId = options.colorAttributeValueId ?? null;

  if (row.variantId !== null) {
    return targetVariantId !== null && row.variantId === targetVariantId ? "VARIANT" : null;
  }
  if (row.colorAttributeValueId !== null) {
    return targetColorId !== null && row.colorAttributeValueId === targetColorId ? "COLOR" : null;
  }
  return "PRODUCT_DEFAULT";
}

function compareMediaRows(a: ColorScopedMediaRow, b: ColorScopedMediaRow): number {
  if (a.isPrimary !== b.isPrimary) {
    return a.isPrimary ? -1 : 1;
  }
  if (a.sortOrder !== b.sortOrder) {
    return a.sortOrder - b.sortOrder;
  }
  return compareLex(a.id, b.id);
}

function toResolvedMediaItem(
  row: ColorScopedMediaRow,
  resolvedFrom: MediaResolutionScope,
): ResolvedMediaItem {
  return {
    id: row.id,
    mediaAssetId: row.mediaAssetId,
    role: row.role,
    resolvedFrom,
    colorAttributeValueId: row.colorAttributeValueId,
    variantId: row.variantId,
    isPrimary: row.isPrimary,
    sortOrder: row.sortOrder,
    assetType: row.assetType,
    validationStatus: "READY",
    ...(row.storageKey !== undefined ? { storageKey: row.storageKey } : {}),
    ...(row.cdnUrl !== undefined ? { cdnUrl: row.cdnUrl } : {}),
    ...(row.mimeType !== undefined ? { mimeType: row.mimeType } : {}),
    ...(row.width !== undefined ? { width: row.width } : {}),
    ...(row.height !== undefined ? { height: row.height } : {}),
    ...(row.dominantColor !== undefined ? { dominantColor: row.dominantColor } : {}),
    ...(row.altText !== undefined ? { altText: row.altText } : {}),
    ...(row.posterAssetId !== undefined ? { posterAssetId: row.posterAssetId } : {}),
    ...(row.lodTier !== undefined ? { lodTier: row.lodTier } : {}),
    ...(row.metadataJson !== undefined ? { metadataJson: row.metadataJson } : {}),
  };
}

/**
 * Resolves storefront-usable media per role with precedence:
 * `variantId` exact match -> `colorAttributeValueId` match -> product default.
 *
 * Strictly filters to `READY` assets, drops `GLB_MODEL` / `VIDEO` lacking a
 * `READY` `IMAGE` `posterAssetId`, and deduplicates `mediaAssetId` within each role.
 */
export function resolveColorScopedMedia(
  rows: ReadonlyArray<ColorScopedMediaRow>,
  options: ResolveColorScopedMediaOptions = {},
): ResolvedMediaBundle {
  const assetLookup = new Map<string, AssetLookupEntry>();
  for (const row of rows) {
    if (!assetLookup.has(row.mediaAssetId)) {
      assetLookup.set(row.mediaAssetId, {
        assetType: row.assetType,
        validationStatus: row.validationStatus,
      });
    }
  }

  const scopedByRole = new Map<
    ProductMediaRole,
    Record<MediaResolutionScope, ColorScopedMediaRow[]>
  >();
  for (const role of PRODUCT_MEDIA_ROLES) {
    scopedByRole.set(role, {
      VARIANT: [],
      COLOR: [],
      PRODUCT_DEFAULT: [],
    });
  }

  for (const row of rows) {
    if (row.validationStatus !== "READY") {
      continue;
    }
    if (!hasReadyPoster(row, assetLookup)) {
      continue;
    }
    const scope = matchScope(row, options);
    if (scope === null) {
      continue;
    }
    const buckets = scopedByRole.get(row.role);
    if (buckets) {
      buckets[scope].push(row);
    }
  }

  const byRoleRecord = {} as Record<ProductMediaRole, readonly ResolvedMediaItem[]>;
  const allItems: ResolvedMediaItem[] = [];
  const scopePriority: readonly MediaResolutionScope[] = ["VARIANT", "COLOR", "PRODUCT_DEFAULT"];

  for (const role of PRODUCT_MEDIA_ROLES) {
    const buckets = scopedByRole.get(role);
    if (!buckets) {
      byRoleRecord[role] = [];
      continue;
    }
    let winningScope: MediaResolutionScope | null = null;
    for (const scope of scopePriority) {
      if (buckets[scope].length > 0) {
        winningScope = scope;
        break;
      }
    }

    if (winningScope === null) {
      byRoleRecord[role] = [];
      continue;
    }

    const sortedRows = [...buckets[winningScope]].sort(compareMediaRows);
    const seenAssetIds = new Set<string>();
    const resolvedForRole: ResolvedMediaItem[] = [];

    for (const row of sortedRows) {
      if (seenAssetIds.has(row.mediaAssetId)) {
        continue;
      }
      seenAssetIds.add(row.mediaAssetId);
      const item = toResolvedMediaItem(row, winningScope);
      resolvedForRole.push(item);
      allItems.push(item);
    }

    byRoleRecord[role] = resolvedForRole;
  }

  return {
    byRole: byRoleRecord,
    items: allItems,
    galleryPrimary: byRoleRecord.GALLERY_PRIMARY[0] ?? null,
    gallerySecondary: byRoleRecord.GALLERY_SECONDARY,
    hoverAlt: byRoleRecord.HOVER_ALT[0] ?? null,
    rackThumbnail: byRoleRecord.RACK_THUMBNAIL[0] ?? null,
    hero3d: byRoleRecord.HERO_3D[0] ?? null,
    turntable360: byRoleRecord.TURNTABLE_360[0] ?? null,
    posterFallback: byRoleRecord.POSTER_FALLBACK[0] ?? null,
    lookbookVideo: byRoleRecord.LOOKBOOK_VIDEO[0] ?? null,
    swatchTexture: byRoleRecord.SWATCH_TEXTURE[0] ?? null,
    fabricMacro: byRoleRecord.FABRIC_MACRO,
  };
}
