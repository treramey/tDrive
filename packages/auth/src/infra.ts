import * as Cloudflare from "@alchemy.run/cloudflare";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

const productionAuthGuardKvId = "f83ecf39865f446c83da2374ba94ea9c";

export const declareAuthGuardKv = Effect.fn("AuthCartridge.declareKv")(
  function* declareAuthGuardKv(id = "AuthGuardKv") {
    const stage = yield* Stage;

    if (stage === "prod") {
      return Cloudflare.KV.Namespace.lookup({
        namespaceId: productionAuthGuardKvId,
      });
    }

    return yield* Cloudflare.KV.Namespace(String(id), {}).pipe(
      retain(stage === "prod")
    );
  }
);
