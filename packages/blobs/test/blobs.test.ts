import { describe, expect, it } from "@effect/vitest";
import { BlobStorePort } from "@tdrive/core";
import { Effect } from "effect";

import { makeR2BlobLayer } from "../src/index.js";

describe("@tdrive/blobs R2 cartridge", () => {
  it.effect(
    "puts, reads, and deletes binary payloads through BlobStorePort",
    () =>
      Effect.gen(function* testRoundtrip() {
        const blobs = yield* BlobStorePort;
        const payload = new Uint8Array([1, 2, 3, 4]);
        yield* blobs.putObject("f1/v1", payload, "application/octet-stream");
        const loaded = yield* blobs.getObject("f1/v1");
        expect([...(loaded ?? [])]).toEqual([1, 2, 3, 4]);
        yield* blobs.deleteObject("f1/v1");
        expect(yield* blobs.getObject("f1/v1")).toBeNull();
      }).pipe(
        Effect.provide(
          (() => {
            const map = new Map<string, Uint8Array>();

            return makeR2BlobLayer({
              delete: (key) => {
                map.delete(key);

                return Promise.resolve();
              },
              get: (key) => {
                const value = map.get(key);

                return Promise.resolve(
                  value === undefined
                    ? null
                    : {
                        arrayBuffer: () =>
                          Promise.resolve(new Uint8Array(value).buffer),
                      }
                );
              },
              put: (key, body) => {
                map.set(key, body);

                return Promise.resolve(undefined);
              },
            });
          })()
        )
      )
  );
});
