import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { mediaAssetMetadataSchema, type HookCalibration } from "@aura/contracts";
import { checkPublishCompleteness, computeCombinationHash, slugify } from "@aura/domain";
import { DEFAULT_IMMUTABLE_CACHE_CONTROL, createS3StorageAdapter } from "@aura/storage";
import { generateUuidV7 } from "@aura/utils";
import { createPrismaClient, type PrismaClient, type ProductMediaRole } from "../src/index.js";

loadDotenv({ path: new URL("../../../.env", import.meta.url) });

const STUDIO_ASSETS_DIR = fileURLToPath(
  new URL("../../../apps/playground/public/studio/", import.meta.url),
);

interface SeedColorOption {
  readonly name: string;
  readonly hex: string;
}

interface FlagshipGarmentSeed {
  readonly slug: string;
  readonly look: string;
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
  readonly category: string;
  readonly pricePaise: number;
  readonly posterFile: string;
  readonly cutoutFile: string;
  readonly fabric: string;
  readonly origin: string;
  readonly weightGrams: number;
  readonly hsnCode: string; // Placeholder — CA REVIEW REQUIRED (BD-01)
  readonly genericName: string;
  readonly sizeGuideName: "Tops & Outerwear" | "Trousers";
  readonly sizes: readonly string[];
  readonly colors: readonly SeedColorOption[];
  readonly hookCalibration: HookCalibration;
}

/**
 * TEMPORARY CONCEPT PLACEHOLDER CATALOG — imagery mirrors apps/playground/public/studio/
 * for Phase 3 development & visual QA only (zero paid credits). Replace imagery and verify
 * HSN codes with CA (BD-01) before production launch.
 */
const FLAGSHIP_GARMENTS: readonly FlagshipGarmentSeed[] = [
  {
    slug: "double-breasted-overcoat",
    look: "01",
    title: "Double-Breasted Overcoat",
    subtitle: "Brushed merino wool twill",
    description:
      "Full-canvas peak lapel cut to hang straight from shoulder to mid-thigh with natural gravity drape. HSN placeholder — CA REVIEW REQUIRED (BD-01).",
    category: "Outerwear",
    pricePaise: 3290000,
    posterFile: "garment-coat-black.jpg",
    cutoutFile: "garment-coat-black-cutout.png",
    fabric: "Wool twill (concept placeholder)",
    origin: "Bengaluru Atelier",
    weightGrams: 1250,
    hsnCode: "62019090",
    genericName: "Overcoat",
    sizeGuideName: "Tops & Outerwear",
    sizes: ["XS", "S", "M", "L", "XL"],
    colors: [
      { name: "Obsidian", hex: "#161617" },
      { name: "Graphite", hex: "#3D3F44" },
      { name: "Espresso", hex: "#352822" },
    ],
    hookCalibration: {
      hookX: 0.517,
      apexY: 0.124,
      widthScale: 1.08,
      needsSvgHook: false,
      stageWidthFactor: 1.06,
      detailOrigin: "50% 34%",
    },
  },
  {
    slug: "unlined-linen-blazer",
    look: "02",
    title: "Unlined Linen Blazer",
    subtitle: "Natural slubbed flax-silk blend",
    description:
      "Unstructured single-breasted tailoring with softened seams designed to ease effortlessly with wear. HSN placeholder — CA REVIEW REQUIRED (BD-01).",
    category: "Tailoring",
    pricePaise: 1890000,
    posterFile: "garment-blazer-ivory.jpg",
    cutoutFile: "garment-blazer-ivory-cutout.png",
    fabric: "Linen-silk weave (concept placeholder)",
    origin: "Jaipur Studio",
    weightGrams: 680,
    hsnCode: "62033190",
    genericName: "Blazer",
    sizeGuideName: "Tops & Outerwear",
    sizes: ["XS", "S", "M", "L", "XL"],
    colors: [
      { name: "Raw Ivory", hex: "#E6DFD1" },
      { name: "Warm Sand", hex: "#C8B9A1" },
      { name: "Stone", hex: "#B8B4AC" },
    ],
    hookCalibration: {
      hookX: 0.495,
      apexY: 0.139,
      widthScale: 1.02,
      needsSvgHook: false,
      stageWidthFactor: 1.03,
      detailOrigin: "48% 39%",
    },
  },
  {
    slug: "ribbed-merino-knit",
    look: "03",
    title: "Ribbed Mock-Neck Knit",
    subtitle: "Heavyweight combed merino yarn",
    description:
      "Substantial vertical rib structure with double-folded neckband and shaped shoulder saddle. HSN placeholder — CA REVIEW REQUIRED (BD-01).",
    category: "Knitwear",
    pricePaise: 1190000,
    posterFile: "garment-knit-espresso.jpg",
    cutoutFile: "garment-knit-espresso-cutout.png",
    fabric: "Ribbed merino wool (concept placeholder)",
    origin: "Ludhiana Mill",
    weightGrams: 540,
    hsnCode: "61101100",
    genericName: "Knit Sweater",
    sizeGuideName: "Tops & Outerwear",
    sizes: ["S", "M", "L", "XL"],
    colors: [
      { name: "Espresso", hex: "#4A382E" },
      { name: "Charcoal", hex: "#2A2B2D" },
      { name: "Oat", hex: "#B9A792" },
    ],
    hookCalibration: {
      hookX: 0.5,
      apexY: 0.121,
      widthScale: 0.96,
      needsSvgHook: true,
      svgHookTopPct: 10.6,
      svgHookHeightPct: 12.2,
      stageWidthFactor: 0.99,
      detailOrigin: "50% 36%",
    },
  },
  {
    slug: "pleated-wool-trouser",
    look: "04",
    title: "Pleated Wide Trouser",
    subtitle: "Tropical wool with knife crease",
    description:
      "Deep double forward pleats hang crisp from a weighted walnut bar with a clean fluid break. HSN placeholder — CA REVIEW REQUIRED (BD-01).",
    category: "Trousers",
    pricePaise: 1390000,
    posterFile: "garment-trouser-charcoal.jpg",
    cutoutFile: "garment-trouser-charcoal-cutout.png",
    fabric: "Tropical virgin wool (concept placeholder)",
    origin: "Bengaluru Atelier",
    weightGrams: 490,
    hsnCode: "62034100",
    genericName: "Trousers",
    sizeGuideName: "Trousers",
    sizes: ["28", "30", "32", "34", "36"],
    colors: [
      { name: "Charcoal", hex: "#313336" },
      { name: "Midnight", hex: "#1B1D20" },
      { name: "Taupe", hex: "#7A7066" },
    ],
    hookCalibration: {
      hookX: 0.497,
      apexY: 0.112,
      widthScale: 0.88,
      needsSvgHook: false,
      stageWidthFactor: 0.92,
      detailOrigin: "50% 28%",
    },
  },
  {
    slug: "bias-silk-column-dress",
    look: "05",
    title: "Bias-Cut Silk Dress",
    subtitle: "Liquid champagne charmeuse",
    description:
      "Cut strictly on the bias so natural cowl waves catch warm directional light in quiet movement. HSN placeholder — CA REVIEW REQUIRED (BD-01).",
    category: "Evening",
    pricePaise: 2490000,
    posterFile: "garment-dress-champagne.jpg",
    cutoutFile: "garment-dress-champagne-cutout.png",
    fabric: "Mulberry silk charmeuse (concept placeholder)",
    origin: "Mumbai Atelier",
    weightGrams: 360,
    hsnCode: "62044900",
    genericName: "Dress",
    sizeGuideName: "Tops & Outerwear",
    sizes: ["XS", "S", "M", "L"],
    colors: [
      { name: "Champagne", hex: "#CFC0AA" },
      { name: "Pearl", hex: "#E5E0D8" },
      { name: "Bronze", hex: "#8E7558" },
    ],
    hookCalibration: {
      hookX: 0.5,
      apexY: 0.055,
      widthScale: 0.86,
      needsSvgHook: true,
      svgHookTopPct: 3.9,
      svgHookHeightPct: 11.4,
      stageWidthFactor: 0.88,
      detailOrigin: "50% 31%",
    },
  },
];

const CATEGORIES = [
  {
    name: "Outerwear",
    slug: "outerwear",
    sortOrder: 1,
    description: "Structured coats and overcoats.",
  },
  {
    name: "Tailoring",
    slug: "tailoring",
    sortOrder: 2,
    description: "Soft-shouldered jackets and suiting.",
  },
  {
    name: "Knitwear",
    slug: "knitwear",
    sortOrder: 3,
    description: "Heavyweight combed merino layers.",
  },
  {
    name: "Trousers",
    slug: "trousers",
    sortOrder: 4,
    description: "Pleated wool and fluid drape bottoms.",
  },
  {
    name: "Evening",
    slug: "evening",
    sortOrder: 5,
    description: "Bias-cut silk and formal silhouettes.",
  },
] as const;

const COLLECTIONS = [
  {
    name: "Obsidian Cinema AW26",
    slug: "obsidian-cinema-aw26",
    description: "Autumn/Winter 2026 flagship capsule shot under low directional lighting.",
  },
  {
    name: "Flagship Rail",
    slug: "flagship-rail",
    description: "Core five garments hung on the interactive showroom rail.",
  },
] as const;

const SIZE_OPTIONS = ["XS", "S", "M", "L", "XL", "28", "30", "32", "34", "36"] as const;
const INITIAL_STOCK_UNITS = 10;

function readPngDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.byteLength < 24) return null;
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buffer.subarray(0, 8).equals(pngSig)) return null;
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function readJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.byteLength < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.byteLength) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1]!;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      };
    }
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2) break;
    offset += 2 + segmentLength;
  }
  return null;
}

function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`${name} is required to run flagship catalog seed`);
  }
  return value.trim();
}

async function isUrlReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureSeedMediaAsset(
  prisma: PrismaClient,
  storage: ReturnType<typeof createS3StorageAdapter>,
  options: {
    publicBucket: string;
    productId: string;
    role: ProductMediaRole;
    fileName: string;
    mimeType: "image/jpeg" | "image/png";
    ext: "jpg" | "png";
    altText: string;
    hookCalibration: HookCalibration;
    isPrimary: boolean;
    sortOrder: number;
  },
): Promise<{ id: string; cdnUrl: string }> {
  const filePath = `${STUDIO_ASSETS_DIR}${options.fileName}`;
  const bytes = await readFile(filePath);
  const checksumSha256 = sha256Hex(bytes);
  const shaShort = checksumSha256.slice(0, 12);
  const storageKey = `media/${options.productId}/${options.role}/${shaShort}.${options.ext}`;
  const cdnUrl = storage.getPublicUrl(storageKey);

  const dims = options.ext === "png" ? readPngDimensions(bytes) : readJpegDimensions(bytes);
  const metadataJson = mediaAssetMetadataSchema.parse({
    isTemporaryPlaceholder: true,
    hookCalibration: options.hookCalibration,
  });

  const existingAsset = await prisma.mediaAsset.findUnique({
    where: { storageKey },
    select: { id: true, cdnUrl: true },
  });

  if (!existingAsset || !(await isUrlReachable(cdnUrl))) {
    await storage.putImmutableObject({
      bucket: options.publicBucket,
      key: storageKey,
      body: bytes,
      contentType: options.mimeType,
      cacheControl: DEFAULT_IMMUTABLE_CACHE_CONTROL,
    });
  }

  const asset = existingAsset
    ? await prisma.mediaAsset.update({
        where: { id: existingAsset.id },
        data: {
          cdnUrl,
          altText: options.altText,
          metadataJson,
          validationStatus: "READY",
          validationError: null,
          ...(dims ? { width: dims.width, height: dims.height } : {}),
        },
        select: { id: true, cdnUrl: true },
      })
    : await prisma.mediaAsset.create({
        data: {
          id: generateUuidV7(),
          storageKey,
          cdnUrl,
          checksumSha256,
          assetType: "IMAGE",
          mimeType: options.mimeType,
          sizeBytes: BigInt(bytes.byteLength),
          width: dims?.width ?? null,
          height: dims?.height ?? null,
          altText: options.altText,
          metadataJson,
          validationStatus: "READY",
          validationError: null,
        },
        select: { id: true, cdnUrl: true },
      });

  const existingLink = await prisma.productMedia.findFirst({
    where: {
      productId: options.productId,
      mediaAssetId: asset.id,
      role: options.role,
      colorAttributeValueId: null,
      variantId: null,
    },
    select: { id: true },
  });

  if (!existingLink) {
    await prisma.productMedia.create({
      data: {
        id: generateUuidV7(),
        productId: options.productId,
        mediaAssetId: asset.id,
        role: options.role,
        isPrimary: options.isPrimary,
        sortOrder: options.sortOrder,
      },
    });
  }

  return { id: asset.id, cdnUrl: asset.cdnUrl ?? cdnUrl };
}

async function seedSizeGuides(prisma: PrismaClient): Promise<Map<string, string>> {
  const topsGuide = await prisma.sizeGuide.upsert({
    where: { name: "Tops & Outerwear" },
    update: {},
    create: {
      id: generateUuidV7(),
      name: "Tops & Outerwear",
      unit: "INCH",
      garmentType: "tops_outerwear",
      notes: "Measured flat across the garment. Placeholder spec — verify with atelier.",
    },
    select: { id: true, name: true },
  });

  const topsRows = [
    { sizeLabel: "XS", chestIn: 36, shoulderIn: 16.5, lengthIn: 26, sortOrder: 1 },
    { sizeLabel: "S", chestIn: 38, shoulderIn: 17.25, lengthIn: 27, sortOrder: 2 },
    { sizeLabel: "M", chestIn: 40, shoulderIn: 18, lengthIn: 28, sortOrder: 3 },
    { sizeLabel: "L", chestIn: 42, shoulderIn: 18.75, lengthIn: 29, sortOrder: 4 },
    { sizeLabel: "XL", chestIn: 44, shoulderIn: 19.5, lengthIn: 30, sortOrder: 5 },
  ];

  for (const row of topsRows) {
    await prisma.sizeGuideMeasurement.upsert({
      where: {
        sizeGuideId_sizeLabel: {
          sizeGuideId: topsGuide.id,
          sizeLabel: row.sizeLabel,
        },
      },
      update: {},
      create: {
        id: generateUuidV7(),
        sizeGuideId: topsGuide.id,
        sizeLabel: row.sizeLabel,
        chestIn: row.chestIn,
        shoulderIn: row.shoulderIn,
        lengthIn: row.lengthIn,
        sortOrder: row.sortOrder,
      },
    });
  }

  const trousersGuide = await prisma.sizeGuide.upsert({
    where: { name: "Trousers" },
    update: {},
    create: {
      id: generateUuidV7(),
      name: "Trousers",
      unit: "INCH",
      garmentType: "trousers",
      notes: "Measured flat across waistband. Placeholder spec — verify with atelier.",
    },
    select: { id: true, name: true },
  });

  const trousersRows = [
    { sizeLabel: "28", waistIn: 28, hipIn: 36, inseamIn: 30, sortOrder: 1 },
    { sizeLabel: "30", waistIn: 30, hipIn: 38, inseamIn: 30.5, sortOrder: 2 },
    { sizeLabel: "32", waistIn: 32, hipIn: 40, inseamIn: 31, sortOrder: 3 },
    { sizeLabel: "34", waistIn: 34, hipIn: 42, inseamIn: 31.5, sortOrder: 4 },
    { sizeLabel: "36", waistIn: 36, hipIn: 44, inseamIn: 32, sortOrder: 5 },
  ];

  for (const row of trousersRows) {
    await prisma.sizeGuideMeasurement.upsert({
      where: {
        sizeGuideId_sizeLabel: {
          sizeGuideId: trousersGuide.id,
          sizeLabel: row.sizeLabel,
        },
      },
      update: {},
      create: {
        id: generateUuidV7(),
        sizeGuideId: trousersGuide.id,
        sizeLabel: row.sizeLabel,
        waistIn: row.waistIn,
        hipIn: row.hipIn,
        inseamIn: row.inseamIn,
        sortOrder: row.sortOrder,
      },
    });
  }

  return new Map([
    [topsGuide.name, topsGuide.id],
    [trousersGuide.name, trousersGuide.id],
  ]);
}

async function main(): Promise<void> {
  const connectionString = requireEnv("DATABASE_URL");
  const publicBucket = requireEnv("S3_BUCKET");
  const privateBucket = requireEnv("S3_PRIVATE_BUCKET");
  const s3Region = requireEnv("S3_REGION");
  const s3AccessKey = requireEnv("S3_ACCESS_KEY");
  const s3SecretKey = requireEnv("S3_SECRET_KEY");
  const s3PublicBaseUrl = requireEnv("S3_PUBLIC_BASE_URL").replace(/\/+$/, "");
  const s3Endpoint = process.env["S3_ENDPOINT"]?.trim() || undefined;

  const prisma = createPrismaClient(connectionString);
  const storage = createS3StorageAdapter({
    S3_ENDPOINT: s3Endpoint,
    S3_REGION: s3Region,
    S3_BUCKET: publicBucket,
    S3_PRIVATE_BUCKET: privateBucket,
    S3_ACCESS_KEY: s3AccessKey,
    S3_SECRET_KEY: s3SecretKey,
    S3_PUBLIC_BASE_URL: s3PublicBaseUrl,
  });

  try {
    // 1. Base store settings (Phase 1)
    await prisma.storeSetting.upsert({
      where: { key: "brand.identity" },
      update: {},
      create: {
        key: "brand.identity",
        valueJson: {
          name: "Aura Elite Clothing",
          currency: "INR",
          locale: "en-IN",
          timezone: "Asia/Kolkata",
        },
      },
    });

    // 2. Default warehouse BLR-01 (Bengaluru, KA)
    const warehouse = await prisma.warehouse.upsert({
      where: { code: "BLR-01" },
      update: {},
      create: {
        id: generateUuidV7(),
        code: "BLR-01",
        name: "Bengaluru Flagship Warehouse",
        stateCode: "KA",
        postalCode: "560001",
        addressJson: {
          line1: "Indiranagar Atelier & Dispatch Hub",
          city: "Bengaluru",
          state: "Karnataka",
          country: "IN",
        },
        isDefault: true,
        isActive: true,
      },
      select: { id: true, code: true },
    });

    // 3. Categories
    const categoryIdByName = new Map<string, string>();
    for (const cat of CATEGORIES) {
      const row = await prisma.category.upsert({
        where: { slug: cat.slug },
        update: {},
        create: {
          id: generateUuidV7(),
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          sortOrder: cat.sortOrder,
          isActive: true,
        },
        select: { id: true, name: true },
      });
      categoryIdByName.set(row.name, row.id);
    }

    // 4. Collections
    const collectionIds: string[] = [];
    for (const col of COLLECTIONS) {
      const row = await prisma.collection.upsert({
        where: { slug: col.slug },
        update: {},
        create: {
          id: generateUuidV7(),
          name: col.name,
          slug: col.slug,
          description: col.description,
          isActive: true,
        },
        select: { id: true },
      });
      collectionIds.push(row.id);
    }

    // 5. Attributes (color swatches + sizes)
    const colorAttr = await prisma.attribute.upsert({
      where: { code: "color" },
      update: {},
      create: {
        id: generateUuidV7(),
        code: "color",
        name: "Color",
        displayType: "SWATCH",
        isVariantAxis: true,
        sortOrder: 1,
      },
      select: { id: true },
    });

    const sizeAttr = await prisma.attribute.upsert({
      where: { code: "size" },
      update: {},
      create: {
        id: generateUuidV7(),
        code: "size",
        name: "Size",
        displayType: "SIZE_BUTTON",
        isVariantAxis: true,
        sortOrder: 2,
      },
      select: { id: true },
    });

    const uniqueColors = new Map<string, SeedColorOption>();
    for (const garment of FLAGSHIP_GARMENTS) {
      for (const color of garment.colors) {
        uniqueColors.set(slugify(color.name), color);
      }
    }

    const colorValueIdBySlug = new Map<string, string>();
    let colorSort = 1;
    for (const [code, color] of uniqueColors) {
      const row = await prisma.attributeValue.upsert({
        where: { attributeId_code: { attributeId: colorAttr.id, code } },
        update: {},
        create: {
          id: generateUuidV7(),
          attributeId: colorAttr.id,
          code,
          label: color.name,
          swatchHex: color.hex.toUpperCase(),
          sortOrder: colorSort,
        },
        select: { id: true },
      });
      colorValueIdBySlug.set(code, row.id);
      colorSort += 1;
    }

    const sizeValueIdByLabel = new Map<string, string>();
    for (let i = 0; i < SIZE_OPTIONS.length; i += 1) {
      const label = SIZE_OPTIONS[i]!;
      const code = slugify(label);
      const row = await prisma.attributeValue.upsert({
        where: { attributeId_code: { attributeId: sizeAttr.id, code } },
        update: {},
        create: {
          id: generateUuidV7(),
          attributeId: sizeAttr.id,
          code,
          label,
          sortOrder: i + 1,
        },
        select: { id: true },
      });
      sizeValueIdByLabel.set(label, row.id);
    }

    // 6. Size guides
    const sizeGuideIdByName = await seedSizeGuides(prisma);

    // 7. Flagship garments, MinIO media, variants & initial RECEIVE stock
    const uploadedUrls: string[] = [];
    for (let gIdx = 0; gIdx < FLAGSHIP_GARMENTS.length; gIdx += 1) {
      const garment = FLAGSHIP_GARMENTS[gIdx]!;
      const categoryId = categoryIdByName.get(garment.category);
      const sizeGuideId = sizeGuideIdByName.get(garment.sizeGuideName);
      if (!categoryId || !sizeGuideId) {
        throw new Error(`Missing category or size guide for ${garment.slug}`);
      }

      const product = await prisma.product.upsert({
        where: { slug: garment.slug },
        update: {
          status: "ACTIVE",
        },
        create: {
          id: generateUuidV7(),
          title: garment.title,
          slug: garment.slug,
          subtitle: garment.subtitle,
          description: garment.description,
          status: "DRAFT",
          fabricComposition: garment.fabric,
          genericName: garment.genericName,
          hsnCode: garment.hsnCode,
          countryOfOrigin: "IN",
          manufacturerDetails: `Aura Elite Clothing Pvt. Ltd., ${garment.origin} — CA REVIEW REQUIRED (BD-01)`,
          netQuantity: "1 Unit",
          baseMrpPaise: BigInt(garment.pricePaise),
          baseSellingPricePaise: BigInt(garment.pricePaise),
          currency: "INR",
          isReturnable: true,
          returnWindowDays: 14,
          sizeGuideId,
          seoTitle: `${garment.title} | Aura Elite Clothing`,
          seoDescription: garment.subtitle,
        },
        select: { id: true, slug: true, publishedAt: true },
      });

      await prisma.productCategory.upsert({
        where: {
          productId_categoryId: {
            productId: product.id,
            categoryId,
          },
        },
        update: {},
        create: {
          productId: product.id,
          categoryId,
          isPrimary: true,
        },
      });

      for (const collectionId of collectionIds) {
        await prisma.collectionProduct.upsert({
          where: {
            collectionId_productId: {
              collectionId,
              productId: product.id,
            },
          },
          update: {},
          create: {
            collectionId,
            productId: product.id,
            sortOrder: gIdx + 1,
          },
        });
      }

      const poster = await ensureSeedMediaAsset(prisma, storage, {
        publicBucket,
        productId: product.id,
        role: "GALLERY_PRIMARY",
        fileName: garment.posterFile,
        mimeType: "image/jpeg",
        ext: "jpg",
        altText: `${garment.title} studio poster (temporary concept placeholder — replace before launch)`,
        hookCalibration: garment.hookCalibration,
        isPrimary: true,
        sortOrder: 0,
      });
      uploadedUrls.push(poster.cdnUrl);

      const cutout = await ensureSeedMediaAsset(prisma, storage, {
        publicBucket,
        productId: product.id,
        role: "RACK_THUMBNAIL",
        fileName: garment.cutoutFile,
        mimeType: "image/png",
        ext: "png",
        altText: `${garment.title} transparent rack cutout (temporary concept placeholder — replace before launch)`,
        hookCalibration: garment.hookCalibration,
        isPrimary: true,
        sortOrder: 0,
      });
      uploadedUrls.push(cutout.cdnUrl);

      const completenessVariants: Array<{
        isActive: boolean;
        sku: string;
        mrpPaise: number;
        sellingPricePaise: number;
      }> = [];

      let sortOrder = 1;
      for (const color of garment.colors) {
        const colorCode = slugify(color.name);
        const colorValueId = colorValueIdBySlug.get(colorCode)!;
        for (const size of garment.sizes) {
          const sizeValueId = sizeValueIdByLabel.get(size)!;
          const attrPairs = [
            { attributeId: colorAttr.id, attributeValueId: colorValueId },
            { attributeId: sizeAttr.id, attributeValueId: sizeValueId },
          ];
          const combinationHash = computeCombinationHash(attrPairs);
          const sku =
            `AE-${garment.look}-${colorCode.toUpperCase().replace(/-/g, "")}-${size.toUpperCase()}`.slice(
              0,
              64,
            );

          const variant = await prisma.productVariant.upsert({
            where: {
              productId_combinationHash: {
                productId: product.id,
                combinationHash,
              },
            },
            update: {},
            create: {
              id: generateUuidV7(),
              productId: product.id,
              sku,
              combinationHash,
              titleSuffix: `${color.name} / ${size}`,
              mrpPaise: BigInt(garment.pricePaise),
              sellingPricePaise: BigInt(garment.pricePaise),
              currency: "INR",
              weightGrams: garment.weightGrams,
              isActive: true,
              sortOrder,
              attributeValues: {
                create: attrPairs.map((p) => ({
                  attributeId: p.attributeId,
                  attributeValueId: p.attributeValueId,
                })),
              },
            },
            select: { id: true, sku: true, isActive: true },
          });
          sortOrder += 1;

          completenessVariants.push({
            isActive: variant.isActive,
            sku: variant.sku,
            mrpPaise: garment.pricePaise,
            sellingPricePaise: garment.pricePaise,
          });

          const level = await prisma.inventoryLevel.upsert({
            where: {
              warehouseId_variantId: {
                warehouseId: warehouse.id,
                variantId: variant.id,
              },
            },
            update: {},
            create: {
              id: generateUuidV7(),
              warehouseId: warehouse.id,
              variantId: variant.id,
              onHandSellable: INITIAL_STOCK_UNITS,
              reserved: 0,
              damaged: 0,
              lowStockThreshold: 3,
            },
            select: { id: true },
          });

          const existingSeedMovement = await prisma.inventoryMovement.findFirst({
            where: {
              inventoryLevelId: level.id,
              movementType: "RECEIVE",
              referenceType: "SEED",
              referenceId: variant.id,
            },
            select: { id: true },
          });

          if (!existingSeedMovement) {
            await prisma.inventoryMovement.create({
              data: {
                id: generateUuidV7(),
                inventoryLevelId: level.id,
                movementType: "RECEIVE",
                quantityDelta: INITIAL_STOCK_UNITS,
                reservedDelta: 0,
                damagedDelta: 0,
                referenceType: "SEED",
                referenceId: variant.id,
                reason: "Flagship catalog initial stock seed",
              },
            });
          }
        }
      }

      const completeness = checkPublishCompleteness({
        hsnCode: garment.hsnCode,
        countryOfOrigin: "IN",
        genericName: garment.genericName,
        manufacturerDetails: `Aura Elite Clothing Pvt. Ltd., ${garment.origin} — CA REVIEW REQUIRED (BD-01)`,
        netQuantity: "1 Unit",
        categoryCount: 1,
        variants: completenessVariants,
        media: [
          {
            role: "GALLERY_PRIMARY",
            assetType: "IMAGE",
            validationStatus: "READY",
          },
        ],
      });

      if (!completeness.ok) {
        throw new Error(
          `Seeded garment ${garment.slug} failed publish completeness: ${completeness.missing.join(", ")}`,
        );
      }

      if (!product.publishedAt) {
        await prisma.product.update({
          where: { id: product.id },
          data: { status: "ACTIVE", publishedAt: new Date() },
        });
      }
    }

    // Verify all seeded media URLs resolve without 404
    const failedUrls: string[] = [];
    for (const url of uploadedUrls) {
      if (!(await isUrlReachable(url))) {
        failedUrls.push(url);
      }
    }
    if (failedUrls.length > 0) {
      throw new Error(`Seeded media URLs returned non-2xx: ${failedUrls.join(", ")}`);
    }

    console.info(
      `Seeded base settings, warehouse ${warehouse.code}, ${CATEGORIES.length} categories, ${COLLECTIONS.length} collections, 2 size guides, ${FLAGSHIP_GARMENTS.length} flagship garments, and verified ${uploadedUrls.length} MinIO media URLs.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
