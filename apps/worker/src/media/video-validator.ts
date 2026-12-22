import { fileTypeFromBuffer } from "file-type";

export const VIDEO_ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set(["video/mp4", "video/webm"]);
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

export type VideoValidationResult =
  | {
      ok: true;
      mimeType: string;
      ext: string;
      sizeBytes: number;
    }
  | {
      ok: false;
      error: string;
    };

function hasMp4FtypHeader(buffer: Buffer): boolean {
  return buffer.byteLength >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
}

function hasWebmEbmlHeader(buffer: Buffer): boolean {
  return (
    buffer.byteLength >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  );
}

/**
 * Validates video container magic bytes (MP4 `ftyp` or WebM EBML `0x1A45DFA3`)
 * and enforces the 30 MB upload cap.
 *
 * Note: Duration, codec, frame rate, and transcode probing (e.g., via ffprobe)
 * are explicitly deferred; this validator does not fabricate media duration or codec fields.
 */
export async function validateVideoHeader(
  buffer: Buffer,
  declaredMime: string,
  maxBytes: number = MAX_VIDEO_BYTES,
): Promise<VideoValidationResult> {
  const normalizedMime = declaredMime.trim().toLowerCase();

  if (buffer.byteLength === 0) {
    return { ok: false, error: "Video buffer is empty" };
  }
  if (buffer.byteLength > maxBytes) {
    return { ok: false, error: `Video exceeds maximum size of ${maxBytes} bytes` };
  }
  if (!VIDEO_ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return { ok: false, error: `Unsupported video MIME type: ${normalizedMime}` };
  }

  const detected = await fileTypeFromBuffer(buffer);
  if (!detected || !VIDEO_ALLOWED_MIME_TYPES.has(detected.mime)) {
    return { ok: false, error: "Video magic bytes do not match MP4 or WebM container" };
  }
  if (detected.mime !== normalizedMime) {
    return {
      ok: false,
      error: `Video MIME mismatch: declared ${normalizedMime}, detected ${detected.mime}`,
    };
  }

  if (detected.mime === "video/mp4") {
    if (!hasMp4FtypHeader(buffer)) {
      return { ok: false, error: "Invalid MP4 container: missing ftyp header" };
    }
    return {
      ok: true,
      mimeType: "video/mp4",
      ext: "mp4",
      sizeBytes: buffer.byteLength,
    };
  }

  if (!hasWebmEbmlHeader(buffer)) {
    return { ok: false, error: "Invalid WebM container: missing EBML header" };
  }
  return {
    ok: true,
    mimeType: "video/webm",
    ext: "webm",
    sizeBytes: buffer.byteLength,
  };
}
