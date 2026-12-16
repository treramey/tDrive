import { describe, expect, it } from "@effect/vitest";
import { FeedbackPort } from "@tdrive/core";
import { Effect } from "effect";

import { makeMemoryFeedbackLayer } from "../src/index.js";

describe("@tdrive/feedback cartridge (L4 replay safety)", () => {
  it.effect(
    "merges duplicate agent reports by digest without duplicating entries",
    () =>
      Effect.gen(function* testMerge() {
        const store = makeMemoryFeedbackLayer();

        const [first, second] = yield* Effect.gen(function* runReports() {
          const port = yield* FeedbackPort;

          const a = yield* port.recordFeedback({
            actual: "returned 500",
            expected: "returned 403",
            kind: "conformance",
            subject: "policy-admin scope",
          });

          const b = yield* port.recordFeedback({
            actual: "returned 500",
            expected: "returned 403",
            kind: "conformance",
            subject: "policy-admin scope",
          });

          return [a, b] as const;
        }).pipe(Effect.provide(store.layer));

        expect(first.merged).toBe(false);
        expect(second.merged).toBe(true);
        expect(second.digest).toBe(first.digest);
        expect(store.list().length).toBe(1);
      })
  );
});
