import { describe, expect, it } from "vitest";
import { validateVideoHeader } from "./video-validator.js";

function makeMinimalMp4(): Buffer {
  // ftyp box: size(20) + "ftyp" + major_brand("isom") + minor_version(0) + compat("isom")
  const box = Buffer.alloc(24);
  box.writeUInt32BE(24, 0);
  box.write("ftyp", 4, "ascii");
  box.write("isom", 8, "ascii");
  box.writeUInt32BE(0, 12);
  box.write("isom", 16, "ascii");
  box.write("mp42", 20, "ascii");
  return box;
}

function makeMinimalWebm(): Buffer {
  // EBML header (0x1A45DFA3) with DocType element (0x4282) = "webm"
  return Buffer.from([
    0x1a,
    0x45,
    0xdf,
    0xa3, // EBML ID
    0x9f, // VINT size = 31
    0x42,
    0x86,
    0x81,
    0x01, // EBMLVersion = 1
    0x42,
    0xf7,
    0x81,
    0x01, // EBMLReadVersion = 1
    0x42,
    0xf2,
    0x81,
    0x04, // EBMLMaxIDLength = 4
    0x42,
    0xf3,
    0x81,
    0x08, // EBMLMaxSizeLength = 8
    0x42,
    0x82,
    0x84,
    0x77,
    0x65,
    0x62,
    0x6d, // DocType = "webm"
    0x42,
    0x87,
    0x81,
    0x04, // DocTypeVersion = 4
    0x42,
    0x85,
    0x81,
    0x02, // DocTypeReadVersion = 2
  ]);
}

describe("validateVideoHeader", () => {
  it("accepts a valid MP4 ftyp header", async () => {
    const res = await validateVideoHeader(makeMinimalMp4(), "video/mp4");
    expect(res).toEqual({
      ok: true,
      mimeType: "video/mp4",
      ext: "mp4",
      sizeBytes: 24,
    });
  });

  it("accepts a valid WebM EBML header", async () => {
    const webm = makeMinimalWebm();
    const res = await validateVideoHeader(webm, "video/webm");
    expect(res).toEqual({
      ok: true,
      mimeType: "video/webm",
      ext: "webm",
      sizeBytes: webm.byteLength,
    });
  });

  it("rejects arbitrary bytes", async () => {
    const res = await validateVideoHeader(Buffer.from("definitely-not-a-video"), "video/mp4");
    expect(res.ok).toBe(false);
  });

  it("rejects MIME mismatch between declared type and container magic bytes", async () => {
    expect((await validateVideoHeader(makeMinimalMp4(), "video/webm")).ok).toBe(false);
    expect((await validateVideoHeader(makeMinimalWebm(), "video/mp4")).ok).toBe(false);
  });

  it("rejects unsupported MIME types", async () => {
    expect((await validateVideoHeader(makeMinimalMp4(), "video/quicktime")).ok).toBe(false);
    expect((await validateVideoHeader(makeMinimalMp4(), "image/svg+xml")).ok).toBe(false);
  });

  it("rejects videos exceeding maxBytes", async () => {
    const res = await validateVideoHeader(makeMinimalMp4(), "video/mp4", 16);
    expect(res.ok).toBe(false);
  });
});
