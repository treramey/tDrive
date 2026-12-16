import { Effect, Layer } from "effect";

import { SemanticPort } from "./ports.js";

export const semanticOffLayer = Layer.succeed(
  SemanticPort,
  SemanticPort.of({
    deleteFileVectors: Effect.fn("SemanticOff.deleteFileVectors")(
      () => Effect.void
    ),
    indexFileText: Effect.fn("SemanticOff.indexFileText")(() =>
      Effect.succeed({ chunks: 0 })
    ),
    querySimilar: Effect.fn("SemanticOff.querySimilar")(() =>
      Effect.succeed({ matches: [], verdict: "unknown" as const })
    ),
    status: Effect.fn("SemanticOff.status")(() =>
      Effect.succeed({
        costNotice: "Semantic search cartridge removed (keyword-only mode)",
        dimensions: 0,
        enabled: false,
        indexedChunks: 0,
        model: "disabled",
      })
    ),
  })
);
