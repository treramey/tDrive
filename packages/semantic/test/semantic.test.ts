import { describe, expect, it } from "@effect/vitest";
import { SemanticPort } from "@tdrive/core";
import { Effect } from "effect";

import { makeSemanticLayer } from "../src/index.js";

describe("@tdrive/semantic cartridge (L3/L6)", () => {
  it.effect(
    "keeps vectorize outage distinct as unknown verdict rather than zero matches",
    () =>
      Effect.gen(function* testOutage() {
        const semantic = yield* SemanticPort;
        const outcome = yield* semantic.querySimilar("invoice", 10);
        expect(outcome.verdict).toBe("unknown");
        expect(outcome.matches).toEqual([]);
      }).pipe(
        Effect.provide(
          makeSemanticLayer({
            dimensions: 384,
            embedder: { embed: () => Promise.resolve([[0.1, 0.2]]) },
            model: "@cf/baai/bge-small-en-v1.5",
            vectorize: {
              deleteByIds: () => Promise.resolve(undefined),
              query: () => Promise.reject(new Error("vectorize down")),
              upsert: () => Promise.resolve(undefined),
            },
          })
        )
      )
  );
});
