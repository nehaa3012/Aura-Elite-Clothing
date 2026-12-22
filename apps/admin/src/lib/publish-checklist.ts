import type { AdminProductDetail } from "@aura/contracts";

export interface ChecklistEntry {
  key: string;
  label: string;
  detail: string;
  passed: boolean;
  optional?: boolean;
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Browser-safe mirror of `checkPublishCompleteness` from `@aura/domain`
 * (avoids importing `node:crypto` into client bundles).
 * Server-side publish endpoint remains authoritative.
 */
export function evaluatePublishChecklist(product: AdminProductDetail): {
  ok: boolean;
  items: ChecklistEntry[];
} {
  const hasReadyGalleryPrimary = product.media.some(
    (item) =>
      item.role === "GALLERY_PRIMARY" &&
      item.mediaAsset.assetType === "IMAGE" &&
      item.mediaAsset.validationStatus === "READY",
  );

  const activeVariants = product.variants.filter((v) => v.isActive);
  const hasValidActiveVariant =
    activeVariants.length > 0 &&
    activeVariants.every(
      (v) =>
        hasText(v.sku) &&
        Number.isSafeInteger(v.mrpPaise) &&
        Number.isSafeInteger(v.sellingPricePaise) &&
        v.sellingPricePaise >= 0 &&
        v.sellingPricePaise <= v.mrpPaise,
    );

  const hasCategory = product.categoryIds.length > 0;

  const hasReady3d = product.media.some(
    (item) => item.role === "HERO_3D" && item.mediaAsset.validationStatus === "READY",
  );
  const hasReady360 = product.media.some(
    (item) => item.role === "TURNTABLE_360" && item.mediaAsset.validationStatus === "READY",
  );
  const hasReadyRack = product.media.some(
    (item) => item.role === "RACK_THUMBNAIL" && item.mediaAsset.validationStatus === "READY",
  );

  const requiredItems: ChecklistEntry[] = [
    {
      key: "galleryPrimaryImage",
      label: "Primary Gallery Image (READY)",
      detail: "At least one validated 2D image with role GALLERY_PRIMARY.",
      passed: hasReadyGalleryPrimary,
    },
    {
      key: "activeVariant",
      label: "Active Sellable Variant (SKU + Pricing)",
      detail: "At least one active variant with SKU and selling price <= MRP.",
      passed: hasValidActiveVariant,
    },
    {
      key: "category",
      label: "Assigned Category",
      detail: "Product must belong to at least one category.",
      passed: hasCategory,
    },
    {
      key: "hsnCode",
      label: "HSN Code",
      detail: "4 to 10 digit GST classification code.",
      passed: hasText(product.hsnCode),
    },
    {
      key: "countryOfOrigin",
      label: "Country of Origin",
      detail: "ISO alpha-2 country code (e.g. IN).",
      passed: hasText(product.countryOfOrigin),
    },
    {
      key: "genericName",
      label: "Generic Name (Legal Metrology)",
      detail: "Required statutory commodity name.",
      passed: hasText(product.genericName),
    },
    {
      key: "manufacturerDetails",
      label: "Manufacturer / Packer Details",
      detail: "Full name and address required by Legal Metrology.",
      passed: hasText(product.manufacturerDetails),
    },
    {
      key: "netQuantity",
      label: "Net Quantity",
      detail: "e.g. 1 Shirt, 1 Set.",
      passed: hasText(product.netQuantity),
    },
  ];

  const optionalItems: ChecklistEntry[] = [
    {
      key: "rackThumbnail",
      label: "Rack Cutout Thumbnail (Optional)",
      detail: "Transparent PNG cutout for Atelier Rail experience.",
      passed: hasReadyRack,
      optional: true,
    },
    {
      key: "hero3d",
      label: "Hero 3D Model .glb (Optional)",
      detail: "Never blocks publishing. Always pair with a READY poster image.",
      passed: hasReady3d,
      optional: true,
    },
    {
      key: "turntable360",
      label: "360° Turntable Sequence (Optional)",
      detail: "Never blocks publishing.",
      passed: hasReady360,
      optional: true,
    },
  ];

  return {
    ok: requiredItems.every((item) => item.passed),
    items: [...requiredItems, ...optionalItems],
  };
}
