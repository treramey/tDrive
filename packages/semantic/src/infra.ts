import * as Cloudflare from "@alchemy.run/cloudflare";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareVectorizeIndex = Effect.fn("SemanticCartridge.declare")(
  function* declareVectorizeIndex(id = "TdriveVectorize") {
    const stage = yield* Stage;

    return yield* Cloudflare.Vectorize.Index(String(id), {
      dimensions: 384,
      metric: "cosine",
    }).pipe(retain(stage === "prod"));
  }
);
