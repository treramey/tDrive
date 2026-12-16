import { describe, expect, it } from "@effect/vitest";
import { AuthGuardPort } from "@tdrive/core";
import { Effect } from "effect";

import { makeKvAuthGuardLayer } from "../src/index.js";

describe("@tdrive/auth KV AuthGuard cartridge (L3)", () => {
  it.effect(
    "returns unknown verdict when KV is unreachable instead of pass or fail",
    () =>
      Effect.gen(function* testUnknownKv() {
        const guard = yield* AuthGuardPort;
        const result = yield* guard.checkRateLimit("ip:1.2.3.4");
        expect(result.verdict).toBe("unknown");
      }).pipe(
        Effect.provide(
          makeKvAuthGuardLayer({
            delete: () => Promise.reject(new Error("kv down")),
            get: () => Promise.reject(new Error("kv down")),
            put: () => Promise.reject(new Error("kv down")),
          })
        )
      )
  );

  it.effect(
    "transitions from pass to fail after exceeding attempt budget",
    () =>
      Effect.gen(function* testRateLimit() {
        const guard = yield* AuthGuardPort;
        const first = yield* guard.recordFailure("ip:1.2.3.4");
        const second = yield* guard.recordFailure("ip:1.2.3.4");
        expect(first.verdict).toBe("pass");
        expect(second.verdict).toBe("fail");
      }).pipe(
        Effect.provide(
          (() => {
            const store = new Map<string, string>();

            return makeKvAuthGuardLayer(
              {
                delete: (key) => {
                  store.delete(key);

                  return Promise.resolve();
                },
                get: (key) => Promise.resolve(store.get(key) ?? null),
                put: (key, value) => {
                  store.set(key, value);

                  return Promise.resolve();
                },
              },
              { maxAttempts: 2 }
            );
          })()
        )
      )
  );
});
