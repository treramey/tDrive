import { BlobStorePort, DependencyUnavailableError } from "@tdrive/core";
import { Effect, Layer } from "effect";

export { declareBucket } from "./infra.js";

export interface R2BucketLike {
  readonly delete: (key: string) => Promise<void>;
  readonly get: (
    key: string
  ) => Promise<{ readonly arrayBuffer: () => Promise<ArrayBuffer> } | null>;
  readonly put: (
    key: string,
    body: Uint8Array,
    options?: { readonly httpMetadata?: { readonly contentType: string } }
  ) => Promise<object | undefined>;
}

export const makeR2BlobLayer = (bucket: R2BucketLike) =>
  Layer.succeed(
    BlobStorePort,
    BlobStorePort.of({
      deleteObject: Effect.fn("R2Blobs.deleteObject")((key) =>
        Effect.tryPromise({
          catch: (cause) =>
            new DependencyUnavailableError({
              dependency: "r2",
              reason: cause instanceof Error ? cause.message : String(cause),
              status: 503,
            }),
          try: () => bucket.delete(key),
        })
      ),
      getObject: Effect.fn("R2Blobs.getObject")(function* getObject(key) {
        const object = yield* Effect.tryPromise({
          catch: (cause) =>
            new DependencyUnavailableError({
              dependency: "r2",
              reason: cause instanceof Error ? cause.message : String(cause),
              status: 503,
            }),
          try: () => bucket.get(key),
        });

        if (object === null) {
          return null;
        }

        const buffer = yield* Effect.tryPromise({
          catch: (cause) =>
            new DependencyUnavailableError({
              dependency: "r2",
              reason: cause instanceof Error ? cause.message : String(cause),
              status: 503,
            }),
          try: () => object.arrayBuffer(),
        });

        return new Uint8Array(buffer);
      }),
      putObject: Effect.fn("R2Blobs.putObject")((key, body, contentType) =>
        Effect.tryPromise({
          catch: (cause) =>
            new DependencyUnavailableError({
              dependency: "r2",
              reason: cause instanceof Error ? cause.message : String(cause),
              status: 503,
            }),
          try: () => bucket.put(key, body, { httpMetadata: { contentType } }),
        }).pipe(Effect.asVoid)
      ),
    })
  );
