export interface PresignedPutInput {
  bucket: string;
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSeconds: number;
}

export interface PresignedPutResult {
  url: string;
  method: "PUT";
  headers: {
    "Content-Type": string;
    "Content-Length": string;
  };
  expiresAt: string;
}

export interface GetObjectBytesInput {
  bucket: string;
  key: string;
  maxBytes: number;
}

export interface GetObjectBytesResult {
  body: Buffer;
  contentType: string | null;
  contentLength: number | null;
  etag: string | null;
}

export interface PutImmutableObjectInput {
  bucket: string;
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
  cacheControl?: string;
}

export interface DeleteObjectInput {
  bucket: string;
  key: string;
}

export interface StorageProvider {
  createPresignedPut(input: PresignedPutInput): Promise<PresignedPutResult>;
  getObjectBytesWithLimit(input: GetObjectBytesInput): Promise<GetObjectBytesResult>;
  putImmutableObject(input: PutImmutableObjectInput): Promise<void>;
  deleteObject(input: DeleteObjectInput): Promise<void>;
  getPublicUrl(key: string): string;
}

export class StorageObjectTooLargeError extends Error {
  public readonly maxBytes: number;
  public readonly receivedBytes: number;

  constructor(maxBytes: number, receivedBytes: number) {
    super(`Storage object exceeds maximum allowed size of ${maxBytes} bytes`);
    this.name = "StorageObjectTooLargeError";
    this.maxBytes = maxBytes;
    this.receivedBytes = receivedBytes;
  }
}

export const DEFAULT_IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

export function assertSafeObjectKey(key: string): string {
  const normalized = key.replace(/^\/+/, "");
  if (normalized.length === 0) {
    throw new Error("Storage object key must not be empty");
  }
  if (normalized.includes("\\")) {
    throw new Error("Storage object key must not contain backslashes");
  }
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      throw new Error("Storage object key must not contain control characters");
    }
  }
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error("Storage object key contains invalid path segments");
  }
  return normalized;
}

function isDestroyableStream(value: unknown): value is { destroy(error?: Error): void } {
  return (
    typeof value === "object" &&
    value !== null &&
    "destroy" in value &&
    typeof (value as { destroy?: unknown }).destroy === "function"
  );
}

function isWebReadableStream(value: unknown): value is ReadableStream<Uint8Array> {
  return (
    typeof value === "object" &&
    value !== null &&
    "getReader" in value &&
    typeof (value as { getReader?: unknown }).getReader === "function"
  );
}

function isAsyncIterableBytes(value: unknown): value is AsyncIterable<Uint8Array> {
  return (
    typeof value === "object" &&
    value !== null &&
    Symbol.asyncIterator in value &&
    typeof (value as { [Symbol.asyncIterator]?: unknown })[Symbol.asyncIterator] === "function"
  );
}

function toBufferChunk(chunk: Uint8Array): Buffer {
  if (Buffer.isBuffer(chunk)) {
    return chunk;
  }
  return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

export async function readStreamBytesWithLimit(
  stream: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | Uint8Array,
  maxBytes: number,
  onAbort?: () => void,
): Promise<Buffer> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError(`maxBytes must be a positive safe integer, received ${String(maxBytes)}`);
  }

  if (stream instanceof Uint8Array) {
    if (stream.byteLength > maxBytes) {
      onAbort?.();
      throw new StorageObjectTooLargeError(maxBytes, stream.byteLength);
    }
    return toBufferChunk(stream);
  }

  const abortStream = (): void => {
    try {
      onAbort?.();
    } catch {
      // Best-effort abort callback.
    }
    if (isDestroyableStream(stream)) {
      try {
        stream.destroy();
      } catch {
        // Best-effort stream destroy.
      }
    }
  };

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  if (isWebReadableStream(stream)) {
    const reader = stream.getReader();
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) {
          break;
        }
        const chunk = result.value;
        if (chunk.byteLength === 0) {
          continue;
        }
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          try {
            onAbort?.();
          } catch {
            // Best-effort abort callback.
          }
          await reader.cancel().catch(() => undefined);
          throw new StorageObjectTooLargeError(maxBytes, totalBytes);
        }
        chunks.push(toBufferChunk(chunk));
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks, totalBytes);
  }

  if (isAsyncIterableBytes(stream)) {
    try {
      for await (const chunk of stream) {
        if (!(chunk instanceof Uint8Array)) {
          abortStream();
          throw new TypeError("Storage stream yielded a non-binary chunk");
        }
        if (chunk.byteLength === 0) {
          continue;
        }
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          abortStream();
          throw new StorageObjectTooLargeError(maxBytes, totalBytes);
        }
        chunks.push(toBufferChunk(chunk));
      }
    } catch (err) {
      if (err instanceof StorageObjectTooLargeError) {
        throw err;
      }
      abortStream();
      throw err;
    }
    return Buffer.concat(chunks, totalBytes);
  }

  throw new TypeError("Unsupported storage response body stream");
}
