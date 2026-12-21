import { describe, expect, it } from "vitest";
import { ALLOWED_GLTF_EXTENSIONS, DEFAULT_GLB_LIMITS, validateGlbBinary } from "./glb-validator.js";

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK_TYPE = 0x4e4f534a;
const BIN_CHUNK_TYPE = 0x004e4942;

function padBuffer(buf: Buffer, alignment: number, fillByte: number): Buffer {
  const remainder = buf.byteLength % alignment;
  if (remainder === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(alignment - remainder, fillByte)]);
}

function buildGlb(gltf: Record<string, unknown>, binData?: Buffer, version = 2): Buffer {
  const jsonBytes = padBuffer(Buffer.from(JSON.stringify(gltf), "utf8"), 4, 0x20);
  const binBytes = binData ? padBuffer(binData, 4, 0x00) : undefined;
  const totalLength = 12 + 8 + jsonBytes.byteLength + (binBytes ? 8 + binBytes.byteLength : 0);

  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(version, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.byteLength, 0);
  jsonHeader.writeUInt32LE(JSON_CHUNK_TYPE, 4);

  if (!binBytes) {
    return Buffer.concat([header, jsonHeader, jsonBytes]);
  }

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBytes.byteLength, 0);
  binHeader.writeUInt32LE(BIN_CHUNK_TYPE, 4);

  return Buffer.concat([header, jsonHeader, jsonBytes, binHeader, binBytes]);
}

function makeFakePngHeader(width: number, height: number): Buffer {
  const png = Buffer.alloc(24);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(13, 8);
  png.write("IHDR", 12, "ascii");
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(height, 20);
  return png;
}

describe("validateGlbBinary", () => {
  it("accepts a valid minimal JSON-only glTF 2.0 GLB", () => {
    const glb = buildGlb({ asset: { version: "2.0" } });
    const res = validateGlbBinary(glb);
    expect(res).toEqual({
      ok: true,
      triangleCount: 0,
      textureMaxDim: null,
      extensionsUsed: [],
      compressionCodec: null,
    });
  });

  it("counts triangles from indexed and non-indexed TRIANGLES primitives", () => {
    const bin = Buffer.alloc(64);
    const glb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: 64 }],
        accessors: [
          { count: 12 }, // 4 triangles (indexed)
          { count: 9 }, // 3 triangles (non-indexed)
        ],
        meshes: [
          {
            primitives: [
              { mode: 4, indices: 0, attributes: { POSITION: 1 } },
              { attributes: { POSITION: 1 } }, // default mode 4
            ],
          },
        ],
      },
      bin,
    );

    const res = validateGlbBinary(glb);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.triangleCount).toBe(7);
    }
  });

  it("accepts all allowlisted extensions and detects draco/meshopt compression", () => {
    const allAllowed = Array.from(ALLOWED_GLTF_EXTENSIONS);
    const dracoGlb = buildGlb({
      asset: { version: "2.0" },
      extensionsUsed: allAllowed,
      extensionsRequired: ["KHR_draco_mesh_compression"],
    });
    const resDraco = validateGlbBinary(dracoGlb);
    expect(resDraco.ok).toBe(true);
    if (resDraco.ok) {
      expect(resDraco.compressionCodec).toBe("draco");
      expect(resDraco.extensionsUsed).toEqual(allAllowed);
    }

    const meshoptGlb = buildGlb({
      asset: { version: "2.0" },
      extensionsUsed: ["EXT_meshopt_compression", "KHR_materials_sheen"],
      extensionsRequired: ["EXT_meshopt_compression"],
    });
    const resMeshopt = validateGlbBinary(meshoptGlb);
    expect(resMeshopt.ok).toBe(true);
    if (resMeshopt.ok) {
      expect(resMeshopt.compressionCodec).toBe("meshopt");
    }
  });

  it("detects embedded PNG dimensions from bufferView and enforces maxTextureDim", () => {
    const png = makeFakePngHeader(1024, 2048);
    const glb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: png.byteLength }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: png.byteLength }],
        images: [{ bufferView: 0, mimeType: "image/png" }],
      },
      png,
    );

    const okRes = validateGlbBinary(glb, { ...DEFAULT_GLB_LIMITS, maxTextureDim: 2048 });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.textureMaxDim).toBe(2048);
    }

    const failRes = validateGlbBinary(glb, { ...DEFAULT_GLB_LIMITS, maxTextureDim: 1024 });
    expect(failRes.ok).toBe(false);
  });

  it("rejects bad magic bytes", () => {
    const buf = Buffer.from("not-a-glb-file-at-all");
    expect(validateGlbBinary(buf).ok).toBe(false);
  });

  it("rejects glTF version 1", () => {
    const glb = buildGlb({ asset: { version: "1.0" } }, undefined, 1);
    expect(validateGlbBinary(glb).ok).toBe(false);
  });

  it("rejects truncated GLB header or body", () => {
    expect(validateGlbBinary(Buffer.alloc(8)).ok).toBe(false);
    const glb = buildGlb({ asset: { version: "2.0" } });
    expect(validateGlbBinary(glb.subarray(0, glb.byteLength - 4)).ok).toBe(false);
  });

  it("rejects trailing polyglot bytes after chunk 0 or chunk 1", () => {
    const glbJsonOnly = buildGlb({ asset: { version: "2.0" } });
    const polyglot1 = Buffer.concat([glbJsonOnly, Buffer.from("<script>alert(1)</script>")]);
    expect(validateGlbBinary(polyglot1).ok).toBe(false);

    // Even if header totalLength is forged to include trailing bytes!
    const forged = Buffer.from(polyglot1);
    forged.writeUInt32LE(forged.byteLength, 8);
    expect(validateGlbBinary(forged).ok).toBe(false);

    const glbWithBin = buildGlb(
      { asset: { version: "2.0" }, buffers: [{ byteLength: 8 }] },
      Buffer.alloc(8),
    );
    const forgedBin = Buffer.concat([glbWithBin, Buffer.from("POLYGLOT")]);
    forgedBin.writeUInt32LE(forgedBin.byteLength, 8);
    expect(validateGlbBinary(forgedBin).ok).toBe(false);
  });

  it("rejects non-JSON chunk 0 or non-BIN chunk 1", () => {
    const glb = buildGlb({ asset: { version: "2.0" } });
    const badChunk0 = Buffer.from(glb);
    badChunk0.writeUInt32LE(BIN_CHUNK_TYPE, 16);
    expect(validateGlbBinary(badChunk0).ok).toBe(false);

    const glbBin = buildGlb(
      { asset: { version: "2.0" }, buffers: [{ byteLength: 4 }] },
      Buffer.alloc(4),
    );
    const badChunk1 = Buffer.from(glbBin);
    // Chunk 1 starts at 12 + 8 + jsonLen
    const jsonLen = badChunk1.readUInt32LE(12);
    badChunk1.writeUInt32LE(0xdeadbeef, 12 + 8 + jsonLen + 4);
    expect(validateGlbBinary(badChunk1).ok).toBe(false);
  });

  it("rejects data:image/svg+xml and external URIs in images[] and buffers[]", () => {
    const svgUri = buildGlb({
      asset: { version: "2.0" },
      images: [{ uri: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }],
    });
    expect(validateGlbBinary(svgUri).ok).toBe(false);

    const externalImage = buildGlb({
      asset: { version: "2.0" },
      images: [{ uri: "https://evil.example/tracker.png" }],
    });
    expect(validateGlbBinary(externalImage).ok).toBe(false);

    const externalBuffer = buildGlb({
      asset: { version: "2.0" },
      buffers: [{ uri: "https://evil.example/mesh.bin", byteLength: 16 }],
    });
    expect(validateGlbBinary(externalBuffer).ok).toBe(false);

    const dataBuffer = buildGlb({
      asset: { version: "2.0" },
      buffers: [{ uri: "data:application/octet-stream;base64,AAAA", byteLength: 3 }],
    });
    expect(validateGlbBinary(dataBuffer).ok).toBe(false);
  });

  it("rejects unknown extensions in extensionsUsed or extensionsRequired", () => {
    const badUsed = buildGlb({
      asset: { version: "2.0" },
      extensionsUsed: ["VENDOR_evil_script"],
    });
    expect(validateGlbBinary(badUsed).ok).toBe(false);

    const badReq = buildGlb({
      asset: { version: "2.0" },
      extensionsRequired: ["KHR_unknown_ext"],
    });
    expect(validateGlbBinary(badReq).ok).toBe(false);
  });

  it("rejects models exceeding triangle cap or maxBytes", () => {
    const highTri = buildGlb({
      asset: { version: "2.0" },
      accessors: [{ count: 90_000 }], // 30,000 triangles
      meshes: [{ primitives: [{ mode: 4, indices: 0 }] }],
    });
    expect(validateGlbBinary(highTri, { maxBytes: 1024 * 1024, maxTriangles: 25_000 }).ok).toBe(
      false,
    );
    expect(validateGlbBinary(highTri, { maxBytes: 1024 * 1024, maxTriangles: 60_000 }).ok).toBe(
      true,
    );
    expect(validateGlbBinary(highTri, { maxBytes: 16, maxTriangles: 60_000 }).ok).toBe(false);
  });

  it("rejects buffers declaring more bytes than BIN chunk contains", () => {
    const glb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: 1024 }],
      },
      Buffer.alloc(16),
    );
    expect(validateGlbBinary(glb).ok).toBe(false);
  });

  it("parses JPEG SOF dimensions across consecutive 0xFF fill bytes and RST markers", () => {
    // SOI + RST0 (standalone, no length) + 0xFF fill byte + SOF0 (width=2048, height=1024)
    const jpegWithFill = Buffer.from([
      0xff,
      0xd8, // SOI
      0xff,
      0xd0, // RST0 (standalone)
      0xff,
      0xff,
      0xc0, // fill byte 0xFF + SOF0 marker
      0x00,
      0x0b, // length = 11
      0x08, // precision
      0x04,
      0x00, // height = 1024
      0x08,
      0x00, // width = 2048
      0x01,
      0x01,
      0x11,
      0x00,
    ]);
    const glb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: jpegWithFill.byteLength }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: jpegWithFill.byteLength }],
        images: [{ bufferView: 0, mimeType: "image/jpeg" }],
      },
      jpegWithFill,
    );

    const okRes = validateGlbBinary(glb, { ...DEFAULT_GLB_LIMITS, maxTextureDim: 2048 });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.textureMaxDim).toBe(2048);
    }

    // Must NOT bypass maxTextureDim when over limit
    const failRes = validateGlbBinary(glb, { ...DEFAULT_GLB_LIMITS, maxTextureDim: 1024 });
    expect(failRes.ok).toBe(false);
  });

  it("rejects images with disallowed mimeType such as image/svg+xml or mismatched magic bytes", () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const svgGlb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: svg.byteLength }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: svg.byteLength }],
        images: [{ bufferView: 0, mimeType: "image/svg+xml" }],
      },
      svg,
    );
    expect(validateGlbBinary(svgGlb).ok).toBe(false);

    const png = makeFakePngHeader(128, 128);
    const mismatchGlb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: png.byteLength }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: png.byteLength }],
        images: [{ bufferView: 0, mimeType: "image/jpeg" }],
      },
      png,
    );
    expect(validateGlbBinary(mismatchGlb).ok).toBe(false);

    const corruptPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const corruptGlb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: corruptPng.byteLength }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: corruptPng.byteLength }],
        images: [{ bufferView: 0, mimeType: "image/png" }],
      },
      corruptPng,
    );
    expect(validateGlbBinary(corruptGlb).ok).toBe(false);
  });

  it("validates KTX2 embedded image header and enforces maxTextureDim", () => {
    const ktx2 = Buffer.alloc(80);
    Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(
      ktx2,
      0,
    );
    ktx2.writeUInt32LE(4096, 20); // pixelWidth
    ktx2.writeUInt32LE(2048, 24); // pixelHeight

    const glb = buildGlb(
      {
        asset: { version: "2.0" },
        buffers: [{ byteLength: ktx2.byteLength }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: ktx2.byteLength }],
        images: [{ bufferView: 0, mimeType: "image/ktx2" }],
      },
      ktx2,
    );

    expect(validateGlbBinary(glb, { ...DEFAULT_GLB_LIMITS, maxTextureDim: 2048 }).ok).toBe(false);
    const okRes = validateGlbBinary(glb, { ...DEFAULT_GLB_LIMITS, maxTextureDim: 4096 });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.textureMaxDim).toBe(4096);
    }
  });

  it("rejects undeclared disallowed keys inside nested extensions objects", () => {
    const nestedEvil = buildGlb({
      asset: { version: "2.0" },
      extensionsUsed: [],
      materials: [
        {
          name: "Silk",
          extensions: {
            VENDOR_undeclared_evil: { url: "https://evil.example" },
          },
        },
      ],
    });
    expect(validateGlbBinary(nestedEvil).ok).toBe(false);
  });
});
