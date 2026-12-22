const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_VERSION = 2;
const GLB_HEADER_BYTES = 12;
const GLB_CHUNK_HEADER_BYTES = 8;
const JSON_CHUNK_TYPE = 0x4e4f534a; // "JSON"
const BIN_CHUNK_TYPE = 0x004e4942; // "BIN\0"

const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });

export const ALLOWED_GLTF_EXTENSIONS: ReadonlySet<string> = new Set([
  "KHR_materials_sheen",
  "KHR_texture_transform",
  "KHR_draco_mesh_compression",
  "EXT_meshopt_compression",
  "EXT_texture_webp",
  "KHR_texture_basisu",
  "KHR_materials_clearcoat",
  "KHR_materials_specular",
  "KHR_materials_ior",
  "KHR_materials_unlit",
]);

export const ALLOWED_GLTF_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/ktx2",
]);

const KTX2_IDENTIFIER = Buffer.from([
  0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const KTX2_MIN_HEADER_BYTES = 80;

export interface GlbValidationLimits {
  maxBytes: number;
  maxTriangles: number;
  maxTextureDim?: number;
}

export const DEFAULT_GLB_LIMITS: GlbValidationLimits = {
  maxBytes: 10 * 1024 * 1024,
  maxTriangles: 60_000,
  maxTextureDim: 2048,
};

export const GLB_LIMITS_BY_LOD: Record<"HERO" | "STANDARD" | "MOBILE", GlbValidationLimits> = {
  HERO: { maxBytes: 10 * 1024 * 1024, maxTriangles: 60_000, maxTextureDim: 2048 },
  STANDARD: { maxBytes: 10 * 1024 * 1024, maxTriangles: 60_000, maxTextureDim: 2048 },
  MOBILE: { maxBytes: 10 * 1024 * 1024, maxTriangles: 25_000, maxTextureDim: 1024 },
};

export type GlbValidationResult =
  | {
      ok: true;
      triangleCount: number;
      textureMaxDim: number | null;
      extensionsUsed: string[];
      compressionCodec: string | null;
    }
  | {
      ok: false;
      error: string;
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readStringArray(
  value: unknown,
  fieldName: string,
): { ok: true; items: string[] } | { ok: false; error: string } {
  if (value === undefined) {
    return { ok: true, items: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, error: `glTF ${fieldName} must be an array` };
  }
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length === 0) {
      return { ok: false, error: `glTF ${fieldName} contains an invalid extension name` };
    }
    items.push(item);
  }
  return { ok: true, items };
}

function readPngDimensions(slice: Buffer): { width: number; height: number } | null {
  if (slice.byteLength < 24) return null;
  if (
    slice[0] !== 0x89 ||
    slice[1] !== 0x50 ||
    slice[2] !== 0x4e ||
    slice[3] !== 0x47 ||
    slice[4] !== 0x0d ||
    slice[5] !== 0x0a ||
    slice[6] !== 0x1a ||
    slice[7] !== 0x0a
  ) {
    return null;
  }
  if (slice.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = slice.readUInt32BE(16);
  const height = slice.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

function readJpegDimensions(slice: Buffer): { width: number; height: number } | null {
  if (slice.byteLength < 4 || slice[0] !== 0xff || slice[1] !== 0xd8) return null;
  let offset = 2;
  while (offset < slice.byteLength) {
    if (slice[offset] !== 0xff) {
      return null;
    }
    // Skip consecutive 0xFF fill bytes per ISO/IEC 10918-1 B.1.1.2.
    while (offset < slice.byteLength && slice[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= slice.byteLength) break;

    const marker = slice[offset];
    offset += 1;
    if (marker === undefined) break;

    // Standalone markers without a length field: SOI, EOI, TEM, RST0-RST7.
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      continue;
    }
    // Stop at SOS (start of entropy-coded scan data); SOF must precede SOS.
    if (marker === 0xda || marker === 0x00) {
      break;
    }

    if (offset + 2 > slice.byteLength) break;
    const segmentLength = slice.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > slice.byteLength) break;
    const isSof =
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3 ||
      marker === 0xc5 ||
      marker === 0xc6 ||
      marker === 0xc7 ||
      marker === 0xc9 ||
      marker === 0xca ||
      marker === 0xcb ||
      marker === 0xcd ||
      marker === 0xce ||
      marker === 0xcf;
    if (isSof && segmentLength >= 7) {
      const height = slice.readUInt16BE(offset + 3);
      const width = slice.readUInt16BE(offset + 5);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += segmentLength;
  }
  return null;
}

function readWebpDimensions(slice: Buffer): { width: number; height: number } | null {
  if (
    slice.byteLength < 20 ||
    slice.toString("ascii", 0, 4) !== "RIFF" ||
    slice.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }
  const fourcc = slice.toString("ascii", 12, 16);
  if (fourcc === "VP8X" && slice.byteLength >= 30) {
    const width = 1 + slice.readUIntLE(24, 3);
    const height = 1 + slice.readUIntLE(27, 3);
    return { width, height };
  }
  if (fourcc === "VP8L" && slice.byteLength >= 25 && slice[20] === 0x2f) {
    const b1 = slice[21] ?? 0;
    const b2 = slice[22] ?? 0;
    const b3 = slice[23] ?? 0;
    const b4 = slice[24] ?? 0;
    const width = 1 + (((b2 & 0x3f) << 8) | b1);
    const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
    return { width, height };
  }
  if (
    fourcc === "VP8 " &&
    slice.byteLength >= 30 &&
    slice[23] === 0x9d &&
    slice[24] === 0x01 &&
    slice[25] === 0x2a
  ) {
    const width = slice.readUInt16LE(26) & 0x3fff;
    const height = slice.readUInt16LE(28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  return null;
}

function readKtx2Dimensions(slice: Buffer): { width: number; height: number } | null {
  if (slice.byteLength < KTX2_MIN_HEADER_BYTES) return null;
  if (!slice.subarray(0, KTX2_IDENTIFIER.byteLength).equals(KTX2_IDENTIFIER)) return null;
  // KTX 2.0 header layout: 12-byte identifier, vkFormat (12), typeSize (16), pixelWidth (20), pixelHeight (24)
  const width = slice.readUInt32LE(20);
  const height = slice.readUInt32LE(24);
  return width > 0 && height > 0 ? { width, height } : null;
}

function readDeclaredImageDimensions(
  slice: Buffer,
  mimeType: string,
): { width: number; height: number } | null {
  switch (mimeType) {
    case "image/png":
      return readPngDimensions(slice);
    case "image/jpeg":
      return readJpegDimensions(slice);
    case "image/webp":
      return readWebpDimensions(slice);
    case "image/ktx2":
      return readKtx2Dimensions(slice);
    default:
      return null;
  }
}

function validateNestedExtensions(
  root: Record<string, unknown>,
): { ok: true; extensions: Set<string> } | { ok: false; error: string } {
  const found = new Set<string>();
  const stack: unknown[] = [root];

  while (stack.length > 0) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      for (const item of current) {
        if (typeof item === "object" && item !== null) {
          stack.push(item);
        }
      }
      continue;
    }
    if (!isPlainObject(current)) {
      continue;
    }

    if (Object.hasOwn(current, "extensions") && current["extensions"] !== undefined) {
      const extObj = current["extensions"];
      if (!isPlainObject(extObj)) {
        return { ok: false, error: "glTF nested extensions field must be an object" };
      }
      for (const extName of Object.keys(extObj)) {
        if (!ALLOWED_GLTF_EXTENSIONS.has(extName)) {
          return {
            ok: false,
            error: `Disallowed glTF extension in nested extensions object: ${extName}`,
          };
        }
        found.add(extName);
      }
    }

    for (const value of Object.values(current)) {
      if (typeof value === "object" && value !== null) {
        stack.push(value);
      }
    }
  }

  return { ok: true, extensions: found };
}

/**
 * Pure binary glTF 2.0 validator (no external parsers or native addons).
 * Enforces exact chunk framing, zero trailing polyglot bytes, self-contained binary
 * resources (no external or `data:` URIs), strict extension allowlist, triangle cap,
 * and texture dimension cap when embedded PNG/JPEG/WebP headers are present.
 */
export function validateGlbBinary(
  buffer: Buffer,
  limits: GlbValidationLimits = DEFAULT_GLB_LIMITS,
): GlbValidationResult {
  if (buffer.byteLength === 0) {
    return { ok: false, error: "GLB buffer is empty" };
  }
  if (buffer.byteLength > limits.maxBytes) {
    return { ok: false, error: `GLB exceeds maximum size of ${limits.maxBytes} bytes` };
  }
  if (buffer.byteLength < GLB_HEADER_BYTES) {
    return { ok: false, error: "Truncated GLB header" };
  }

  const magic = buffer.readUInt32LE(0);
  if (magic !== GLB_MAGIC) {
    return { ok: false, error: "Invalid GLB magic header" };
  }

  const version = buffer.readUInt32LE(4);
  if (version !== GLB_VERSION) {
    return { ok: false, error: `Unsupported glTF version ${version}; expected version 2` };
  }

  const declaredLength = buffer.readUInt32LE(8);
  if (declaredLength !== buffer.byteLength) {
    return {
      ok: false,
      error: `GLB length mismatch: header declares ${declaredLength} bytes, actual is ${buffer.byteLength}`,
    };
  }

  if (declaredLength < GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES) {
    return { ok: false, error: "Missing GLB JSON chunk header" };
  }

  const chunk0Length = buffer.readUInt32LE(GLB_HEADER_BYTES);
  const chunk0Type = buffer.readUInt32LE(GLB_HEADER_BYTES + 4);
  if (chunk0Type !== JSON_CHUNK_TYPE) {
    return { ok: false, error: "GLB chunk 0 must be JSON" };
  }
  const chunk0Start = GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES;
  if (chunk0Length === 0 || chunk0Length > declaredLength - chunk0Start) {
    return { ok: false, error: "Invalid GLB JSON chunk length" };
  }
  if (chunk0Length % 4 !== 0) {
    return { ok: false, error: "GLB JSON chunk length must be 4-byte aligned" };
  }

  const chunk0End = chunk0Start + chunk0Length;
  const jsonBytes = buffer.subarray(chunk0Start, chunk0End);

  let binBytes: Buffer | null = null;
  if (chunk0End !== declaredLength) {
    const remaining = declaredLength - chunk0End;
    if (remaining < GLB_CHUNK_HEADER_BYTES) {
      return { ok: false, error: "Trailing bytes detected after GLB JSON chunk" };
    }
    const chunk1Length = buffer.readUInt32LE(chunk0End);
    const chunk1Type = buffer.readUInt32LE(chunk0End + 4);
    if (chunk1Type !== BIN_CHUNK_TYPE) {
      return { ok: false, error: "GLB chunk 1 must be BIN" };
    }
    if (chunk1Length % 4 !== 0) {
      return { ok: false, error: "GLB BIN chunk length must be 4-byte aligned" };
    }
    const chunk1Start = chunk0End + GLB_CHUNK_HEADER_BYTES;
    if (chunk1Length !== declaredLength - chunk1Start) {
      return { ok: false, error: "Trailing polyglot bytes or invalid GLB BIN chunk length" };
    }
    binBytes = buffer.subarray(chunk1Start, declaredLength);
  }

  let gltf: unknown;
  try {
    const jsonText = UTF8_DECODER.decode(jsonBytes);
    gltf = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: "Invalid UTF-8 or malformed JSON in GLB chunk 0" };
  }

  if (!isPlainObject(gltf)) {
    return { ok: false, error: "GLB JSON root must be an object" };
  }

  const asset = gltf["asset"];
  if (!isPlainObject(asset) || asset["version"] !== "2.0") {
    return { ok: false, error: 'GLB asset.version must be "2.0"' };
  }

  const extUsedRes = readStringArray(gltf["extensionsUsed"], "extensionsUsed");
  if (!extUsedRes.ok) {
    return extUsedRes;
  }
  const extReqRes = readStringArray(gltf["extensionsRequired"], "extensionsRequired");
  if (!extReqRes.ok) {
    return extReqRes;
  }

  for (const ext of extUsedRes.items) {
    if (!ALLOWED_GLTF_EXTENSIONS.has(ext)) {
      return { ok: false, error: `Disallowed glTF extension in extensionsUsed: ${ext}` };
    }
  }
  for (const ext of extReqRes.items) {
    if (!ALLOWED_GLTF_EXTENSIONS.has(ext)) {
      return { ok: false, error: `Disallowed glTF extension in extensionsRequired: ${ext}` };
    }
  }

  const nestedExtRes = validateNestedExtensions(gltf);
  if (!nestedExtRes.ok) {
    return nestedExtRes;
  }

  const buffers = gltf["buffers"];
  if (buffers !== undefined) {
    if (!Array.isArray(buffers)) {
      return { ok: false, error: "glTF buffers must be an array" };
    }
    const availableBinBytes = binBytes?.byteLength ?? 0;
    for (const buf of buffers) {
      if (!isPlainObject(buf)) {
        return { ok: false, error: "glTF buffer entry must be an object" };
      }
      if (Object.hasOwn(buf, "uri") && buf["uri"] !== undefined) {
        return { ok: false, error: "External and data URIs in glTF buffers are forbidden" };
      }
      const byteLength = buf["byteLength"];
      if (!isNonNegativeInt(byteLength)) {
        return { ok: false, error: "glTF buffer byteLength must be a non-negative integer" };
      }
      if (byteLength > availableBinBytes) {
        return { ok: false, error: "glTF buffer byteLength exceeds embedded BIN chunk" };
      }
    }
  }

  const bufferViews = gltf["bufferViews"];
  if (bufferViews !== undefined && !Array.isArray(bufferViews)) {
    return { ok: false, error: "glTF bufferViews must be an array" };
  }

  let textureMaxDim: number | null = null;
  const images = gltf["images"];
  if (images !== undefined) {
    if (!Array.isArray(images)) {
      return { ok: false, error: "glTF images must be an array" };
    }
    for (const img of images) {
      if (!isPlainObject(img)) {
        return { ok: false, error: "glTF image entry must be an object" };
      }
      if (Object.hasOwn(img, "uri") && img["uri"] !== undefined) {
        return { ok: false, error: "External and data URIs in glTF images are forbidden" };
      }
      const rawMime = img["mimeType"];
      if (typeof rawMime !== "string") {
        return { ok: false, error: "glTF image entry must declare an allowed mimeType" };
      }
      const mimeType = rawMime.trim().toLowerCase();
      if (!ALLOWED_GLTF_IMAGE_MIME_TYPES.has(mimeType)) {
        return { ok: false, error: `Disallowed glTF image mimeType: ${mimeType}` };
      }
      const bufferViewIdx = img["bufferView"];
      if (
        bufferViewIdx === undefined ||
        !isNonNegativeInt(bufferViewIdx) ||
        !Array.isArray(bufferViews) ||
        bufferViewIdx >= bufferViews.length
      ) {
        return { ok: false, error: "glTF image must reference a valid bufferView" };
      }
      const bv = bufferViews[bufferViewIdx];
      if (!isPlainObject(bv) || !binBytes) {
        return { ok: false, error: "glTF image bufferView cannot be resolved from BIN chunk" };
      }
      const byteOffset = bv["byteOffset"] === undefined ? 0 : bv["byteOffset"];
      const byteLength = bv["byteLength"];
      if (
        !isNonNegativeInt(byteOffset) ||
        !isNonNegativeInt(byteLength) ||
        byteOffset > binBytes.byteLength ||
        byteLength > binBytes.byteLength - byteOffset
      ) {
        return { ok: false, error: "glTF image bufferView exceeds BIN chunk bounds" };
      }
      const imageSlice = binBytes.subarray(byteOffset, byteOffset + byteLength);
      const dims = readDeclaredImageDimensions(imageSlice, mimeType);
      if (!dims) {
        return {
          ok: false,
          error: `Embedded glTF image bytes do not match valid ${mimeType} header`,
        };
      }
      const maxDim = Math.max(dims.width, dims.height);
      textureMaxDim = textureMaxDim === null ? maxDim : Math.max(textureMaxDim, maxDim);
      if (limits.maxTextureDim !== undefined && maxDim > limits.maxTextureDim) {
        return {
          ok: false,
          error: `Embedded texture dimension ${maxDim}px exceeds limit ${limits.maxTextureDim}px`,
        };
      }
    }
  }

  const accessors = gltf["accessors"];
  if (accessors !== undefined && !Array.isArray(accessors)) {
    return { ok: false, error: "glTF accessors must be an array" };
  }

  let triangleCount = 0;
  const meshes = gltf["meshes"];
  if (meshes !== undefined) {
    if (!Array.isArray(meshes)) {
      return { ok: false, error: "glTF meshes must be an array" };
    }
    for (const mesh of meshes) {
      if (!isPlainObject(mesh)) {
        return { ok: false, error: "glTF mesh entry must be an object" };
      }
      const primitives = mesh["primitives"];
      if (!Array.isArray(primitives)) {
        return { ok: false, error: "glTF mesh primitives must be an array" };
      }
      for (const primitive of primitives) {
        if (!isPlainObject(primitive)) {
          return { ok: false, error: "glTF primitive entry must be an object" };
        }
        const mode = primitive["mode"] === undefined ? 4 : primitive["mode"];
        if (!isNonNegativeInt(mode) || mode > 6) {
          return { ok: false, error: "glTF primitive has unsupported rendering mode" };
        }
        if (mode < 4) {
          continue;
        }

        let accessorIndex: unknown;
        if (primitive["indices"] !== undefined) {
          accessorIndex = primitive["indices"];
        } else if (isPlainObject(primitive["attributes"])) {
          accessorIndex = primitive["attributes"]["POSITION"];
        }

        if (accessorIndex === undefined) {
          continue;
        }
        if (
          !isNonNegativeInt(accessorIndex) ||
          !Array.isArray(accessors) ||
          accessorIndex >= accessors.length
        ) {
          return { ok: false, error: "glTF primitive references an invalid accessor" };
        }
        const accessor = accessors[accessorIndex];
        if (!isPlainObject(accessor) || !isNonNegativeInt(accessor["count"])) {
          return { ok: false, error: "glTF accessor count must be a non-negative integer" };
        }
        const count = accessor["count"];
        const primTriangles = mode === 4 ? Math.floor(count / 3) : Math.max(0, count - 2);
        triangleCount += primTriangles;
        if (triangleCount > limits.maxTriangles) {
          return {
            ok: false,
            error: `GLB triangle count ${triangleCount} exceeds limit ${limits.maxTriangles}`,
          };
        }
      }
    }
  }

  const allExtensions = new Set([
    ...extUsedRes.items,
    ...extReqRes.items,
    ...nestedExtRes.extensions,
  ]);
  let compressionCodec: string | null = null;
  if (allExtensions.has("KHR_draco_mesh_compression")) {
    compressionCodec = "draco";
  } else if (allExtensions.has("EXT_meshopt_compression")) {
    compressionCodec = "meshopt";
  }

  return {
    ok: true,
    triangleCount,
    textureMaxDim,
    extensionsUsed: extUsedRes.items,
    compressionCodec,
  };
}
