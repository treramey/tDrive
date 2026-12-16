import { AuthGuardPort } from "@tdrive/core";
import { Effect, Layer, Result, Schema } from "effect";

export { declareAuthGuardKv } from "./infra.js";

export interface KvStoreLike {
  readonly delete: (key: string) => Promise<void>;
  readonly get: (key: string) => Promise<string | null>;
  readonly put: (
    key: string,
    value: string,
    options: { readonly expirationTtl: number }
  ) => Promise<void>;
}

const CounterSchema = Schema.fromJsonString(
  Schema.Struct({
    count: Schema.Int,
  })
);

export const makeKvAuthGuardLayer = (
  store: KvStoreLike,
  options: {
    readonly maxAttempts?: number;
    readonly windowSeconds?: number;
  } = {}
) => {
  const maxAttempts = options.maxAttempts ?? 10;
  const windowSeconds = options.windowSeconds ?? 300;

  return Layer.succeed(
    AuthGuardPort,
    AuthGuardPort.of({
      checkRateLimit: Effect.fn("KvAuthGuard.checkRateLimit")(
        function* checkRateLimit(key) {
          const raw = yield* Effect.tryPromise({
            catch: () => "kv-unavailable" as const,
            try: () => store.get(key),
          }).pipe(Effect.result);

          if (Result.isFailure(raw)) {
            return {
              retryAfterSeconds: null,
              verdict: "unknown" as const,
            };
          }

          if (raw.success === null) {
            return { retryAfterSeconds: null, verdict: "pass" as const };
          }

          const parsed = yield* Schema.decodeEffect(CounterSchema)(
            raw.success
          ).pipe(Effect.result);

          if (Result.isFailure(parsed)) {
            return {
              retryAfterSeconds: null,
              verdict: "unknown" as const,
            };
          }

          return parsed.success.count >= maxAttempts
            ? {
                retryAfterSeconds: windowSeconds,
                verdict: "fail" as const,
              }
            : { retryAfterSeconds: null, verdict: "pass" as const };
        }
      ),
      recordFailure: Effect.fn("KvAuthGuard.recordFailure")(
        function* recordFailure(key) {
          const raw = yield* Effect.tryPromise({
            catch: () => "kv-unavailable" as const,
            try: () => store.get(key),
          }).pipe(Effect.result);

          if (Result.isFailure(raw)) {
            return {
              retryAfterSeconds: null,
              verdict: "unknown" as const,
            };
          }

          let previous = 0;

          if (raw.success !== null) {
            const parsed = yield* Schema.decodeEffect(CounterSchema)(
              raw.success
            ).pipe(Effect.result);

            if (Result.isSuccess(parsed)) {
              previous = parsed.success.count;
            }
          }

          const nextCount = previous + 1;

          const write = yield* Effect.tryPromise({
            catch: () => "kv-unavailable" as const,
            try: () =>
              store.put(key, JSON.stringify({ count: nextCount }), {
                expirationTtl: windowSeconds,
              }),
          }).pipe(Effect.result);

          if (Result.isFailure(write)) {
            return {
              retryAfterSeconds: null,
              verdict: "unknown" as const,
            };
          }

          return nextCount >= maxAttempts
            ? {
                retryAfterSeconds: windowSeconds,
                verdict: "fail" as const,
              }
            : { retryAfterSeconds: null, verdict: "pass" as const };
        }
      ),
      reset: Effect.fn("KvAuthGuard.reset")((key) =>
        Effect.tryPromise({
          catch: () => "kv-unavailable" as const,
          try: () => store.delete(key),
        }).pipe(Effect.ignore)
      ),
    })
  );
};
