import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { validateAndNormalizeImage } from "./image-validator.js";

describe("validateAndNormalizeImage", () => {
  it("rejects spoofed HTML disguised as JPEG", async () => {
    const html = Buffer.from("<!doctype html><html><script>alert(1)</script></html>");
    const res = await validateAndNormalizeImage(html, "image/jpeg");
    expect(res.ok).toBe(false);
  });

  it("rejects SVG disguised as PNG or declared as SVG", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
    );
    expect((await validateAndNormalizeImage(svg, "image/png")).ok).toBe(false);
    expect((await validateAndNormalizeImage(svg, "image/svg+xml")).ok).toBe(false);
  });

  it("rejects MIME mismatch between declared type and magic bytes", async () => {
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 120, g: 40, b: 20 } },
    })
      .png()
      .toBuffer();

    const res = await validateAndNormalizeImage(png, "image/jpeg");
    expect(res.ok).toBe(false);
  });

  it("validates real JPEG, strips EXIF metadata, and extracts dimensions + dominant hex", async () => {
    const withExif = await sharp({
      create: { width: 64, height: 48, channels: 3, background: { r: 180, g: 30, b: 40 } },
    })
      .jpeg({ quality: 95 })
      .withExif({
        IFD0: {
          Artist: "Aura Secret Camera",
          Copyright: "Confidential",
        },
      })
      .toBuffer();

    const beforeMeta = await sharp(withExif).metadata();
    expect(beforeMeta.exif).toBeDefined();

    const res = await validateAndNormalizeImage(withExif, "image/jpeg");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mimeType).toBe("image/jpeg");
      expect(res.ext).toBe("jpg");
      expect(res.width).toBe(64);
      expect(res.height).toBe(48);
      expect(res.dominantColor).toMatch(/^#[0-9a-f]{6}$/);

      const afterMeta = await sharp(res.buffer).metadata();
      expect(afterMeta.exif).toBeUndefined();
    }
  });

  it("validates real PNG and WebP images", async () => {
    const png = await sharp({
      create: { width: 32, height: 32, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const pngRes = await validateAndNormalizeImage(png, "image/png");
    expect(pngRes.ok).toBe(true);
    if (pngRes.ok) {
      expect(pngRes.ext).toBe("png");
      expect(pngRes.width).toBe(32);
      expect(pngRes.height).toBe(32);
    }

    const webp = await sharp({
      create: { width: 40, height: 24, channels: 3, background: { r: 200, g: 180, b: 140 } },
    })
      .webp()
      .toBuffer();
    const webpRes = await validateAndNormalizeImage(webp, "image/webp");
    expect(webpRes.ok).toBe(true);
    if (webpRes.ok) {
      expect(webpRes.ext).toBe("webp");
      expect(webpRes.width).toBe(40);
      expect(webpRes.height).toBe(24);
    }
  });

  it("rejects images exceeding pixel dimension limits", async () => {
    const png = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 0, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();

    const res = await validateAndNormalizeImage(png, "image/png", {
      maxBytes: 10 * 1024 * 1024,
      maxWidth: 64,
      maxHeight: 64,
      maxPixels: 100 * 100,
    });
    expect(res.ok).toBe(false);
  });

  it("rejects corrupted bytes with a PNG signature", async () => {
    const corrupted = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0xff, 0xff,
    ]);
    const res = await validateAndNormalizeImage(corrupted, "image/png");
    expect(res.ok).toBe(false);
  });
});
