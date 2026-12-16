import { DependencyUnavailableError, SemanticPort } from "@tdrive/core";
import type { SemanticMatch } from "@tdrive/core";
import { Effect, Layer, Result } from "effect";

export { declareVectorizeIndex } from "./infra.js";

export interface VectorizeLike {
  readonly deleteByIds: (ids: readonly string[]) => Promise<object | undefined>;
  readonly query: (
    vector: readonly number[],
    options: { readonly topK: number }
  ) => Promise<{
    readonly matches: readonly {
      readonly id: string;
      readonly score: number;
    }[];
  }>;
  readonly upsert: (
    vectors: readonly {
      readonly id: string;
      readonly values: readonly number[];
    }[]
  ) => Promise<object | undefined>;
}

export interface EmbeddingModelLike {
  readonly embed: (
    texts: readonly string[]
  ) => Promise<readonly (readonly number[])[]>;
}

export const makeSemanticLayer = (options: {
  readonly dimensions: number;
  readonly embedder: EmbeddingModelLike;
  readonly model: string;
  readonly vectorize: VectorizeLike;
}) =>
  Layer.succeed(
    SemanticPort,
    SemanticPort.of({
      deleteFileVectors: Effect.fn("Semantic.deleteFileVectors")((fileId) =>
        Effect.tryPromise({
          catch: (cause) =>
            new DependencyUnavailableError({
              dependency: "vectorize",
              reason: cause instanceof Error ? cause.message : String(cause),
              status: 503,
            }),
          try: () => options.vectorize.deleteByIds([`${fileId}:0`]),
        }).pipe(Effect.asVoid)
      ),
      indexFileText: Effect.fn("Semantic.indexFileText")(
        function* indexFileText({ fileId, text }) {
          const vectors = yield* Effect.tryPromise({
            catch: (cause) =>
              new DependencyUnavailableError({
                dependency: "workers-ai",
                reason: cause instanceof Error ? cause.message : String(cause),
                status: 503,
              }),
            try: () => options.embedder.embed([text]),
          });

          const [first] = vectors;

          if (first === undefined) {
            return { chunks: 0 };
          }

          yield* Effect.tryPromise({
            catch: (cause) =>
              new DependencyUnavailableError({
                dependency: "vectorize",
                reason: cause instanceof Error ? cause.message : String(cause),
                status: 503,
              }),
            try: () =>
              options.vectorize.upsert([{ id: `${fileId}:0`, values: first }]),
          });

          return { chunks: 1 };
        }
      ),
      querySimilar: Effect.fn("Semantic.querySimilar")(
        function* querySimilar(query, limit) {
          const embedded = yield* Effect.tryPromise({
            catch: () => "ai-unavailable" as const,
            try: () => options.embedder.embed([query]),
          }).pipe(Effect.result);

          if (Result.isFailure(embedded)) {
            const empty: readonly SemanticMatch[] = [];

            return { matches: empty, verdict: "unknown" as const };
          }

          const [vector] = embedded.success;

          if (vector === undefined) {
            const empty: readonly SemanticMatch[] = [];

            return { matches: empty, verdict: "unknown" as const };
          }

          const queried = yield* Effect.tryPromise({
            catch: () => "vectorize-unavailable" as const,
            try: () => options.vectorize.query(vector, { topK: limit }),
          }).pipe(Effect.result);

          if (Result.isFailure(queried)) {
            const empty: readonly SemanticMatch[] = [];

            return { matches: empty, verdict: "unknown" as const };
          }

          return {
            matches: queried.success.matches.map((match) => ({
              fileId: match.id.split(":")[0] ?? match.id,
              score: match.score,
            })),
            verdict: "pass" as const,
          };
        }
      ),
      status: Effect.fn("Semantic.status")(() =>
        Effect.succeed({
          costNotice: "Semantic search powered by Workers AI and Vectorize",
          dimensions: options.dimensions,
          enabled: true,
          indexedChunks: 0,
          model: options.model,
        })
      ),
    })
  );
