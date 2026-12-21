import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  assertSafeObjectKey,
  DEFAULT_IMMUTABLE_CACHE_CONTROL,
  readStreamBytesWithLimit,
  StorageObjectTooLargeError,
  type DeleteObjectInput,
  type GetObjectBytesInput,
  type GetObjectBytesResult,
  type PresignedPutInput,
  type PresignedPutResult,
  type PutImmutableObjectInput,
  type StorageProvider,
} from "./storage.provider.js";

export interface S3StorageConfig {
  S3_ENDPOINT?: string | undefined;
  S3_REGION: string;
  S3_ACCESS_KEY: string;
  S3_SECRET_KEY: string;
  S3_PUBLIC_BASE_URL: string;
}

export interface S3StorageAdapterOptions {
  presignUrl?: typeof getSignedUrl;
}

function buildS3ClientConfig(env: S3StorageConfig): S3ClientConfig {
  const config: S3ClientConfig = {
    region: env.S3_REGION,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY,
      secretAccessKey: env.S3_SECRET_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  };

  if (env.S3_ENDPOINT) {
    config.endpoint = env.S3_ENDPOINT.replace(/\/+$/, "");
    config.forcePathStyle = true;
  }

  return config;
}

function destroyBodyIfPossible(body: unknown): void {
  if (typeof body !== "object" || body === null) {
    return;
  }
  if ("destroy" in body && typeof (body as { destroy?: unknown }).destroy === "function") {
    try {
      (body as { destroy: () => void }).destroy();
    } catch {
      // Best-effort destroy.
    }
    return;
  }
  if ("cancel" in body && typeof (body as { cancel?: unknown }).cancel === "function") {
    void (body as { cancel: () => Promise<void> }).cancel().catch(() => undefined);
  }
}

export function createS3StorageAdapterFromClient(
  client: S3Client,
  publicBaseUrl: string,
  options: S3StorageAdapterOptions = {},
): StorageProvider {
  const normalizedPublicBaseUrl = publicBaseUrl.replace(/\/+$/, "");
  const presignUrl = options.presignUrl ?? getSignedUrl;

  return {
    async createPresignedPut(input: PresignedPutInput): Promise<PresignedPutResult> {
      const safeKey = assertSafeObjectKey(input.key);
      if (!Number.isSafeInteger(input.contentLength) || input.contentLength <= 0) {
        throw new RangeError(
          `contentLength must be a positive safe integer, received ${String(input.contentLength)}`,
        );
      }
      if (!Number.isFinite(input.expiresInSeconds) || input.expiresInSeconds <= 0) {
        throw new RangeError(
          `expiresInSeconds must be a positive number, received ${String(input.expiresInSeconds)}`,
        );
      }

      const command = new PutObjectCommand({
        Bucket: input.bucket,
        Key: safeKey,
        ContentType: input.contentType,
        ContentLength: input.contentLength,
      });

      const url = await presignUrl(client, command, {
        expiresIn: input.expiresInSeconds,
      });

      return {
        url,
        method: "PUT",
        headers: {
          "Content-Type": input.contentType,
          "Content-Length": String(input.contentLength),
        },
        expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000).toISOString(),
      };
    },

    async getObjectBytesWithLimit(input: GetObjectBytesInput): Promise<GetObjectBytesResult> {
      const safeKey = assertSafeObjectKey(input.key);
      if (!Number.isSafeInteger(input.maxBytes) || input.maxBytes <= 0) {
        throw new RangeError(
          `maxBytes must be a positive safe integer, received ${String(input.maxBytes)}`,
        );
      }

      const abortController = new AbortController();
      const command = new GetObjectCommand({
        Bucket: input.bucket,
        Key: safeKey,
      });

      const response = await client.send(command, {
        abortSignal: abortController.signal,
      });

      const declaredLength =
        typeof response.ContentLength === "number" && Number.isFinite(response.ContentLength)
          ? response.ContentLength
          : null;

      if (declaredLength !== null && declaredLength > input.maxBytes) {
        destroyBodyIfPossible(response.Body);
        abortController.abort();
        throw new StorageObjectTooLargeError(input.maxBytes, declaredLength);
      }

      if (!response.Body) {
        return {
          body: Buffer.alloc(0),
          contentType: response.ContentType ?? null,
          contentLength: declaredLength,
          etag: response.ETag ?? null,
        };
      }

      const body = await readStreamBytesWithLimit(
        response.Body as AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | Uint8Array,
        input.maxBytes,
        () => {
          destroyBodyIfPossible(response.Body);
          abortController.abort();
        },
      );

      return {
        body,
        contentType: response.ContentType ?? null,
        contentLength: declaredLength,
        etag: response.ETag ?? null,
      };
    },

    async putImmutableObject(input: PutImmutableObjectInput): Promise<void> {
      const safeKey = assertSafeObjectKey(input.key);
      const command = new PutObjectCommand({
        Bucket: input.bucket,
        Key: safeKey,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: input.cacheControl ?? DEFAULT_IMMUTABLE_CACHE_CONTROL,
      });
      await client.send(command);
    },

    async deleteObject(input: DeleteObjectInput): Promise<void> {
      const safeKey = assertSafeObjectKey(input.key);
      const command = new DeleteObjectCommand({
        Bucket: input.bucket,
        Key: safeKey,
      });
      await client.send(command);
    },

    getPublicUrl(key: string): string {
      const safeKey = assertSafeObjectKey(key);
      const encodedPath = safeKey
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/");
      return `${normalizedPublicBaseUrl}/${encodedPath}`;
    },
  };
}

export function createS3StorageAdapter(env: S3StorageConfig): StorageProvider {
  const client = new S3Client(buildS3ClientConfig(env));
  return createS3StorageAdapterFromClient(client, env.S3_PUBLIC_BASE_URL);
}
