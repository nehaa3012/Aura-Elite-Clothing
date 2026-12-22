import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";

export const IMAGE_ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export interface ImageValidationLimits {
  maxBytes: number;
  maxWidth: number;
  maxHeight: number;
  maxPixels: number;
}

export const DEFAULT_IMAGE_LIMITS: ImageValidationLimits = {
  maxBytes: 10 * 1024 * 1024,
  maxWidth: 8192,
  maxHeight: 8192,
  maxPixels: 50_000_000,
};

export type ImageValidationResult =
  | {
      ok: true;
      buffer: Buffer;
      mimeType: string;
      ext: string;
      width: number;
      height: number;
      dominantColor: string;
    }
  | {
      ok: false;
      error: string;
    };

function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

/**
 * Validates image magic bytes, rejects HTML/SVG/MIME spoofing, enforces pixel limits,
 * applies EXIF orientation and strips EXIF/GPS/XMP metadata via re-encoding with sharp,
 * and computes the dominant color hex string.
 */
export async function validateAndNormalizeImage(
  buffer: Buffer,
  declaredMime: string,
  limits: ImageValidationLimits = DEFAULT_IMAGE_LIMITS,
): Promise<ImageValidationResult> {
  const normalizedMime = declaredMime.trim().toLowerCase();

  if (buffer.byteLength === 0) {
    return { ok: false, error: "Image buffer is empty" };
  }
  if (buffer.byteLength > limits.maxBytes) {
    return { ok: false, error: `Image exceeds maximum size of ${limits.maxBytes} bytes` };
  }
  if (!IMAGE_ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return { ok: false, error: `Unsupported or prohibited image MIME type: ${normalizedMime}` };
  }

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !IMAGE_ALLOWED_MIME_TYPES.has(detected.mime)) {
    return { ok: false, error: "Image magic bytes do not match an allowed raster image format" };
  }
  if (detected.mime !== normalizedMime) {
    return {
      ok: false,
      error: `Image MIME mismatch: declared ${normalizedMime}, detected ${detected.mime}`,
    };
  }

  try {
    const decoder = sharp(buffer, {
      failOn: "error",
      limitInputPixels: limits.maxPixels,
    });
    const metadata = await decoder.metadata();
    const srcWidth = metadata.width;
    const srcHeight = metadata.height;

    if (!srcWidth || !srcHeight || srcWidth <= 0 || srcHeight <= 0) {
      return { ok: false, error: "Image dimensions could not be determined" };
    }
    if (srcWidth > limits.maxWidth || srcHeight > limits.maxHeight) {
      return {
        ok: false,
        error: `Image dimensions ${srcWidth}x${srcHeight} exceed maximum ${limits.maxWidth}x${limits.maxHeight}`,
      };
    }
    if (srcWidth * srcHeight > limits.maxPixels) {
      return { ok: false, error: `Image pixel count exceeds maximum ${limits.maxPixels}` };
    }

    // Without .withMetadata() / .keepExif(), sharp strips EXIF, GPS, IPTC, and XMP on output.
    // Calling .rotate() first bakes EXIF orientation into the pixel data before stripping metadata.
    let pipeline = sharp(buffer, {
      failOn: "error",
      limitInputPixels: limits.maxPixels,
    }).rotate();

    switch (detected.mime) {
      case "image/jpeg":
        pipeline = pipeline.jpeg({ quality: 92 });
        break;
      case "image/png":
        pipeline = pipeline.png();
        break;
      case "image/webp":
        pipeline = pipeline.webp({ quality: 90 });
        break;
      case "image/avif":
        pipeline = pipeline.avif({ quality: 80 });
        break;
      default:
        return { ok: false, error: `Unsupported image MIME type: ${detected.mime}` };
    }

    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    const stats = await sharp(data).stats();
    const dominantColor = rgbToHex(stats.dominant.r, stats.dominant.g, stats.dominant.b);
    const ext = MIME_TO_EXT[detected.mime];
    if (!ext) {
      return { ok: false, error: `Missing extension mapping for MIME type: ${detected.mime}` };
    }

    return {
      ok: true,
      buffer: data,
      mimeType: detected.mime,
      ext,
      width: info.width,
      height: info.height,
      dominantColor,
    };
  } catch {
    return { ok: false, error: "Invalid or corrupted image file" };
  }
}
