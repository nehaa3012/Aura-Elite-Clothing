import { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import {
  createS3StorageAdapter,
  createS3StorageAdapterFromClient,
  DEFAULT_IMMUTABLE_CACHE_CONTROL,
  readStreamBytesWithLimit,
  StorageObjectTooLargeError,
} from "./index.js";

describe("@aura/storage", () => {
  describe("createS3StorageAdapter presigning and public URLs", () => {
    it("uses path-style addressing when S3_ENDPOINT is set (MinIO/R2)", async () => {
      const adapter = createS3StorageAdapter({
        S3_ENDPOINT: "http://localhost:9000/",
        S3_REGION: "us-east-1",
        S3_ACCESS_KEY: "test-access-key",
        S3_SECRET_KEY: "test-secret-key",
        S3_PUBLIC_BASE_URL: "https://cdn.auraelite.in/",
      });

      const presigned = await adapter.createPresignedPut({
        bucket: "aura-private",
        key: "uploads/pending/asset-1.glb",
        contentType: "model/gltf-binary",
        contentLength: 1024,
        expiresInSeconds: 300,
      });

      const parsedUrl = new URL(presigned.url);
      expect(parsedUrl.origin).toBe("http://localhost:9000");
      expect(parsedUrl.pathname).toBe("/aura-private/uploads/pending/asset-1.glb");
      expect(parsedUrl.searchParams.get("X-Amz-Expires")).toBe("300");
      expect(parsedUrl.searchParams.has("x-amz-checksum-crc32")).toBe(false);
      expect(presigned.method).toBe("PUT");
      expect(presigned.headers).toEqual({
        "Content-Type": "model/gltf-binary",
        "Content-Length": "1024",
      });
      expect(Number.isNaN(Date.parse(presigned.expiresAt))).toBe(false);
      expect(adapter.getPublicUrl("/media/prod-1/HERO_3D/abcdef123456.glb")).toBe(
        "https://cdn.auraelite.in/media/prod-1/HERO_3D/abcdef123456.glb",
      );
    });

    it("omits endpoint override for standard AWS S3 virtual-hosted URLs", async () => {
      const adapter = createS3StorageAdapter({
        S3_REGION: "ap-south-1",
        S3_ACCESS_KEY: "test-access-key",
        S3_SECRET_KEY: "test-secret-key",
        S3_PUBLIC_BASE_URL: "https://cdn.auraelite.in",
      });

      const presigned = await adapter.createPresignedPut({
        bucket: "aura-private-prod",
        key: "uploads/pending/asset-2.jpg",
        contentType: "image/jpeg",
        contentLength: 2048,
        expiresInSeconds: 120,
      });

      const parsedUrl = new URL(presigned.url);
      expect(parsedUrl.hostname).toBe("aura-private-prod.s3.ap-south-1.amazonaws.com");
      expect(parsedUrl.pathname).toBe("/uploads/pending/asset-2.jpg");
    });

    it("rejects path traversal and control characters in keys", () => {
      const adapter = createS3StorageAdapter({
        S3_REGION: "ap-south-1",
        S3_ACCESS_KEY: "k",
        S3_SECRET_KEY: "s",
        S3_PUBLIC_BASE_URL: "https://cdn.auraelite.in",
      });

      expect(() => adapter.getPublicUrl("")).toThrow();
      expect(() => adapter.getPublicUrl("media/../secret")).toThrow();
      expect(() => adapter.getPublicUrl("media\\secret")).toThrow();
      expect(() => adapter.getPublicUrl("media/a\nb.jpg")).toThrow();
    });
  });

  describe("readStreamBytesWithLimit", () => {
    it("reads exact boundary size successfully", async () => {
      const stream = Readable.from([Buffer.from("ab"), Buffer.from("cd"), Buffer.from("ef")]);
      const result = await readStreamBytesWithLimit(stream, 6);
      expect(result.toString("utf8")).toBe("abcdef");
    });

    it("aborts and destroys a Node Readable stream the moment bytes exceed maxBytes", async () => {
      let chunksEmitted = 0;
      const onAbort = vi.fn();
      const source = new Readable({
        read() {
          chunksEmitted += 1;
          if (chunksEmitted <= 10) {
            this.push(Buffer.alloc(1024, chunksEmitted));
          } else {
            this.push(null);
          }
        },
      });

      await expect(readStreamBytesWithLimit(source, 2500, onAbort)).rejects.toBeInstanceOf(
        StorageObjectTooLargeError,
      );

      expect(onAbort).toHaveBeenCalledTimes(1);
      expect(source.destroyed).toBe(true);
      expect(chunksEmitted).toBeLessThan(10);
    });

    it("cancels a Web ReadableStream when bytes exceed maxBytes", async () => {
      const onAbort = vi.fn();
      const cancelled = vi.fn();
      let pulls = 0;
      const webStream = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulls += 1;
          if (pulls <= 10) {
            controller.enqueue(new Uint8Array(100));
          } else {
            controller.close();
          }
        },
        cancel: cancelled,
      });

      await expect(readStreamBytesWithLimit(webStream, 250, onAbort)).rejects.toBeInstanceOf(
        StorageObjectTooLargeError,
      );

      expect(onAbort).toHaveBeenCalledTimes(1);
      expect(cancelled).toHaveBeenCalledTimes(1);
      expect(pulls).toBeLessThan(10);
    });
  });

  describe("getObjectBytesWithLimit, putImmutableObject, deleteObject", () => {
    it("aborts immediately when declared ContentLength exceeds maxBytes", async () => {
      const body = Readable.from([Buffer.alloc(100)]);
      const send = vi.fn().mockResolvedValue({
        ContentLength: 5000,
        ContentType: "image/jpeg",
        Body: body,
      });
      const adapter = createS3StorageAdapterFromClient(
        { send } as unknown as S3Client,
        "https://cdn.auraelite.in",
      );

      await expect(
        adapter.getObjectBytesWithLimit({
          bucket: "aura-private",
          key: "uploads/pending/huge.jpg",
          maxBytes: 1024,
        }),
      ).rejects.toBeInstanceOf(StorageObjectTooLargeError);

      expect(body.destroyed).toBe(true);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(GetObjectCommand);
    });

    it("aborts stream and triggers AbortSignal when streamed bytes exceed maxBytes despite small ContentLength", async () => {
      let emitted = 0;
      const body = new Readable({
        read() {
          emitted += 1;
          if (emitted <= 20) {
            this.push(Buffer.alloc(1024, 0x41));
          } else {
            this.push(null);
          }
        },
      });
      let capturedSignal: AbortSignal | undefined;
      const send = vi.fn().mockImplementation((_cmd, opts?: { abortSignal?: AbortSignal }) => {
        capturedSignal = opts?.abortSignal;
        return Promise.resolve({
          ContentLength: 512,
          ContentType: "application/octet-stream",
          Body: body,
        });
      });

      const adapter = createS3StorageAdapterFromClient(
        { send } as unknown as S3Client,
        "https://cdn.auraelite.in",
      );

      await expect(
        adapter.getObjectBytesWithLimit({
          bucket: "aura-private",
          key: "uploads/pending/sneaky.glb",
          maxBytes: 3000,
        }),
      ).rejects.toBeInstanceOf(StorageObjectTooLargeError);

      expect(body.destroyed).toBe(true);
      expect(capturedSignal?.aborted).toBe(true);
      expect(emitted).toBeLessThan(20);
    });

    it("returns object bytes and metadata when within limit", async () => {
      const payload = Buffer.from("hello-aura");
      const send = vi.fn().mockResolvedValue({
        ContentLength: payload.byteLength,
        ContentType: "image/webp",
        ETag: '"etag-1"',
        Body: Readable.from([payload]),
      });
      const adapter = createS3StorageAdapterFromClient(
        { send } as unknown as S3Client,
        "https://cdn.auraelite.in",
      );

      const res = await adapter.getObjectBytesWithLimit({
        bucket: "aura-private",
        key: "uploads/pending/ok.webp",
        maxBytes: 1024,
      });

      expect(res.body).toEqual(payload);
      expect(res.contentType).toBe("image/webp");
      expect(res.contentLength).toBe(payload.byteLength);
      expect(res.etag).toBe('"etag-1"');
    });

    it("puts immutable objects with default immutable Cache-Control and deletes objects", async () => {
      const send = vi.fn().mockResolvedValue({});
      const adapter = createS3StorageAdapterFromClient(
        { send } as unknown as S3Client,
        "https://cdn.auraelite.in",
      );

      const body = Buffer.from("img");
      await adapter.putImmutableObject({
        bucket: "aura-public",
        key: "media/p1/GALLERY_PRIMARY/1234567890ab.webp",
        body,
        contentType: "image/webp",
      });
      await adapter.deleteObject({
        bucket: "aura-private",
        key: "uploads/pending/tmp.webp",
      });

      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(PutObjectCommand);
      const putCmd = send.mock.calls[0]?.[0] as PutObjectCommand;
      expect(putCmd.input).toEqual({
        Bucket: "aura-public",
        Key: "media/p1/GALLERY_PRIMARY/1234567890ab.webp",
        Body: body,
        ContentType: "image/webp",
        CacheControl: DEFAULT_IMMUTABLE_CACHE_CONTROL,
      });

      expect(send.mock.calls[1]?.[0]).toBeInstanceOf(DeleteObjectCommand);
      const delCmd = send.mock.calls[1]?.[0] as DeleteObjectCommand;
      expect(delCmd.input).toEqual({
        Bucket: "aura-private",
        Key: "uploads/pending/tmp.webp",
      });
    });
  });
});
