import * as Cloudflare from "@alchemy.run/cloudflare";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareBucket = Effect.fn("BlobsCartridge.declare")(
  function* declareBucket(id = "TdriveBucket") {
    const stage = yield* Stage;

    return yield* Cloudflare.R2.Bucket(String(id), {}).pipe(
      retain(stage === "prod")
    );
  }
);
