import * as Cloudflare from "@alchemy.run/cloudflare";
import { adopt } from "alchemy/AdoptPolicy";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareVectorizeIndex = Effect.fn("SemanticCartridge.declare")(
  function* declareVectorizeIndex(id = "TdriveVectorize") {
    const stage = yield* Stage;
    const isProd = stage === "prod";

    return yield* Cloudflare.Vectorize.Index(
      String(id),
      isProd
        ? {
            dimensions: 384,
            metric: "cosine",
            name: "adrive-production",
          }
        : {
            dimensions: 384,
            metric: "cosine",
          }
    ).pipe(adopt(isProd), retain(isProd));
  }
);
