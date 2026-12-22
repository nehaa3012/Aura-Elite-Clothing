import { z } from "zod";
import { hexColorSchema, httpUrlSchema, isoDateTimeSchema, uuidSchema } from "../common/index.js";

export const mediaAssetTypeSchema = z.enum([
  "IMAGE",
  "VIDEO",
  "GLB_MODEL",
  "USDZ_MODEL",
  "SEQUENCE_MANIFEST",
  "TEXTURE_MAP",
  "ENVIRONMENT_HDR",
]);

export type MediaAssetType = z.infer<typeof mediaAssetTypeSchema>;

export const uploadableMediaAssetTypeSchema = z.enum([
  "IMAGE",
  "VIDEO",
  "GLB_MODEL",
  "SEQUENCE_MANIFEST",
]);

export type UploadableMediaAssetType = z.infer<typeof uploadableMediaAssetTypeSchema>;

export const mediaLodTierSchema = z.enum(["HERO", "STANDARD", "MOBILE"]);

export type MediaLodTier = z.infer<typeof mediaLodTierSchema>;

export const mediaValidationStatusSchema = z.enum(["PENDING", "PROCESSING", "READY", "REJECTED"]);

export type MediaValidationStatus = z.infer<typeof mediaValidationStatusSchema>;

export const productMediaRoleSchema = z.enum([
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
]);

export type ProductMediaRole = z.infer<typeof productMediaRoleSchema>;

export const mediaResolutionScopeSchema = z.enum(["VARIANT", "COLOR", "PRODUCT_DEFAULT"]);

export type MediaResolutionScope = z.infer<typeof mediaResolutionScopeSchema>;

const BANNED_UPLOAD_MIME_TYPES = new Set(["image/svg+xml", "text/html"]);

export const MEDIA_UPLOAD_LIMITS: Record<
  UploadableMediaAssetType,
  { readonly allowedMimeTypes: readonly string[]; readonly maxBytes: number }
> = {
  IMAGE: {
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif"],
    maxBytes: 10 * 1024 * 1024,
  },
  VIDEO: {
    allowedMimeTypes: ["video/mp4", "video/webm"],
    maxBytes: 30 * 1024 * 1024,
  },
  GLB_MODEL: {
    allowedMimeTypes: ["model/gltf-binary"],
    maxBytes: 10 * 1024 * 1024,
  },
  SEQUENCE_MANIFEST: {
    allowedMimeTypes: ["application/json"],
    maxBytes: 64 * 1024,
  },
};

export const hookCalibrationSchema = z.strictObject({
  hookX: z.number().finite().min(0).max(1),
  apexY: z.number().finite().min(0).max(1),
  widthScale: z.number().finite().min(0.4).max(1.8),
  needsSvgHook: z.boolean(),
  svgHookTopPct: z.number().finite().min(0).max(100).optional(),
  svgHookHeightPct: z.number().finite().min(0).max(100).optional(),
  detailOrigin: z.string().trim().min(1).max(60).optional(),
  stageWidthFactor: z.number().finite().min(0.4).max(1.8).optional(),
});

export type HookCalibration = z.infer<typeof hookCalibrationSchema>;

export const turntable360ManifestSchema = z.strictObject({
  frameAssetIds: z.array(uuidSchema).min(12).max(72),
  fps: z.number().int().min(12).max(24).default(16),
});

export type Turntable360Manifest = z.infer<typeof turntable360ManifestSchema>;

const vec3TupleSchema = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);

export const mediaAssetMetadataSchema = z.strictObject({
  isTemporaryPlaceholder: z.boolean().optional(),
  hookCalibration: hookCalibrationSchema.optional(),
  turntable360: turntable360ManifestSchema.optional(),
  boundingBox: z
    .strictObject({
      min: vec3TupleSchema,
      max: vec3TupleSchema,
    })
    .optional(),
  cameraPreset: z
    .strictObject({
      position: vec3TupleSchema,
      target: vec3TupleSchema,
      fov: z.number().finite().positive().max(120).optional(),
    })
    .optional(),
  hangerOffset: vec3TupleSchema.optional(),
  frameCount: z.number().int().min(12).max(72).optional(),
  fps: z.number().int().min(12).max(24).optional(),
  swatchColorHex: hexColorSchema.optional(),
});

export type MediaAssetMetadata = z.infer<typeof mediaAssetMetadataSchema>;

export const presignMediaBodySchema = z
  .strictObject({
    productId: uuidSchema,
    role: productMediaRoleSchema,
    assetType: uploadableMediaAssetTypeSchema,
    mimeType: z.string().trim().toLowerCase().min(1).max(100),
    sizeBytes: z.number().int().positive(),
    lodTier: mediaLodTierSchema.nullable().optional(),
    altText: z.string().trim().min(1).max(255).nullable().optional(),
    posterAssetId: uuidSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (BANNED_UPLOAD_MIME_TYPES.has(data.mimeType)) {
      ctx.addIssue({
        code: "custom",
        path: ["mimeType"],
        message: `MIME type ${data.mimeType} is strictly prohibited.`,
      });
      return;
    }

    const rule = MEDIA_UPLOAD_LIMITS[data.assetType];
    if (!rule.allowedMimeTypes.includes(data.mimeType)) {
      ctx.addIssue({
        code: "custom",
        path: ["mimeType"],
        message: `MIME type ${data.mimeType} is not allowed for assetType ${data.assetType}.`,
      });
    }

    if (data.sizeBytes > rule.maxBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["sizeBytes"],
        message: `File size exceeds maximum ${rule.maxBytes} bytes for assetType ${data.assetType}.`,
      });
    }
  });

export type PresignMediaBody = z.infer<typeof presignMediaBodySchema>;

export const presignMediaResponseSchema = z.strictObject({
  mediaAssetId: uuidSchema,
  uploadUrl: httpUrlSchema,
  method: z.literal("PUT"),
  headers: z.strictObject({
    "Content-Type": z.string().min(1),
    "Content-Length": z.string().min(1),
  }),
  storageKey: z.string().min(1),
  expiresAt: isoDateTimeSchema,
});

export type PresignMediaResponse = z.infer<typeof presignMediaResponseSchema>;

export const mediaIdParamsSchema = z.strictObject({
  id: uuidSchema,
});

export const productMediaParamsSchema = z.strictObject({
  productId: uuidSchema,
});

export const productMediaItemParamsSchema = z.strictObject({
  productId: uuidSchema,
  productMediaId: uuidSchema,
});

export const confirmMediaResponseSchema = z.strictObject({
  id: uuidSchema,
  validationStatus: mediaValidationStatusSchema,
  validationError: z.string().nullable(),
  enqueued: z.boolean(),
});

export type ConfirmMediaResponse = z.infer<typeof confirmMediaResponseSchema>;

export const updateMediaMetadataBodySchema = z
  .strictObject({
    altText: z.string().trim().min(1).max(255).nullable().optional(),
    hookCalibration: hookCalibrationSchema.optional(),
    posterAssetId: uuidSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.altText !== undefined ||
      data.hookCalibration !== undefined ||
      data.posterAssetId !== undefined,
    { message: "At least one metadata field must be provided." },
  );

export type UpdateMediaMetadataBody = z.infer<typeof updateMediaMetadataBodySchema>;

export const mediaAssetDtoSchema = z.strictObject({
  id: uuidSchema,
  storageKey: z.string().min(1),
  cdnUrl: z.string().nullable(),
  checksumSha256: z.string().length(64).nullable(),
  assetVersion: z.number().int().positive(),
  assetType: mediaAssetTypeSchema,
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  dominantColor: hexColorSchema.nullable(),
  altText: z.string().nullable(),
  posterAssetId: uuidSchema.nullable(),
  lodTier: mediaLodTierSchema.nullable(),
  compressionCodec: z.string().nullable(),
  triangleCount: z.number().int().nonnegative().nullable(),
  textureMaxDim: z.number().int().positive().nullable(),
  metadataJson: mediaAssetMetadataSchema.nullable(),
  validationStatus: mediaValidationStatusSchema,
  validationError: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export type MediaAssetDto = z.infer<typeof mediaAssetDtoSchema>;

export const attachProductMediaBodySchema = z.strictObject({
  mediaAssetId: uuidSchema,
  role: productMediaRoleSchema,
  colorAttributeValueId: uuidSchema.nullable().optional(),
  variantId: uuidSchema.nullable().optional(),
  posterAssetId: uuidSchema.nullable().optional(),
  isPrimary: z.boolean().default(false),
  sortOrder: z.number().int().min(0).default(0),
});

export type AttachProductMediaBody = z.infer<typeof attachProductMediaBodySchema>;

export const productMediaItemSchema = z.strictObject({
  id: uuidSchema,
  productId: uuidSchema,
  colorAttributeValueId: uuidSchema.nullable(),
  variantId: uuidSchema.nullable(),
  mediaAssetId: uuidSchema,
  role: productMediaRoleSchema,
  isPrimary: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: isoDateTimeSchema,
  mediaAsset: mediaAssetDtoSchema,
});

export type ProductMediaItem = z.infer<typeof productMediaItemSchema>;

export const reorderProductMediaBodySchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        productMediaId: uuidSchema,
        sortOrder: z.number().int().min(0),
        isPrimary: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(200),
});

export type ReorderProductMediaBody = z.infer<typeof reorderProductMediaBodySchema>;

export const productMediaListResponseSchema = z.strictObject({
  items: z.array(productMediaItemSchema),
});

export type ProductMediaListResponse = z.infer<typeof productMediaListResponseSchema>;

export const publicMediaItemSchema = z.strictObject({
  id: uuidSchema,
  mediaAssetId: uuidSchema,
  role: productMediaRoleSchema,
  resolvedFrom: mediaResolutionScopeSchema.optional(),
  colorAttributeValueId: uuidSchema.nullable(),
  variantId: uuidSchema.nullable(),
  isPrimary: z.boolean(),
  sortOrder: z.number().int(),
  assetType: mediaAssetTypeSchema,
  cdnUrl: z.string().min(1),
  mimeType: z.string().min(1),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  dominantColor: hexColorSchema.nullable(),
  altText: z.string().nullable(),
  posterAssetId: uuidSchema.nullable(),
  posterUrl: z.string().nullable().optional(),
  lodTier: mediaLodTierSchema.nullable(),
  hookCalibration: hookCalibrationSchema.nullable().optional(),
  turntable360: turntable360ManifestSchema.nullable().optional(),
});

export type PublicMediaItem = z.infer<typeof publicMediaItemSchema>;
