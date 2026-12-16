import * as Cloudflare from "@alchemy.run/cloudflare";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareAuthGuardKv = Effect.fn("AuthCartridge.declareKv")(
  function* declareAuthGuardKv(id = "AuthGuardKv") {
    const stage = yield* Stage;

    return yield* Cloudflare.KV.Namespace(String(id), {}).pipe(
      retain(stage === "prod")
    );
  }
);
