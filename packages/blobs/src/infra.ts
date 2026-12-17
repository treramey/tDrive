import * as Cloudflare from "@alchemy.run/cloudflare";
import { adopt } from "alchemy/AdoptPolicy";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareBucket = Effect.fn("BlobsCartridge.declare")(
  function* declareBucket(id = "TdriveBucket") {
    const stage = yield* Stage;
    const isProd = stage === "prod";

    return yield* Cloudflare.R2.Bucket(
      String(id),
      isProd ? { name: "adrive-production" } : {}
    ).pipe(adopt(isProd), retain(isProd));
  }
);
