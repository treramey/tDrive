import * as Cloudflare from "@alchemy.run/cloudflare";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareDatabase = Effect.fn("DatabaseCartridge.declare")(
  function* declareDatabase(id = "TdriveDb") {
    const stage = yield* Stage;

    return yield* Cloudflare.D1.Database(String(id), {
      primaryLocationHint: "wnam",
    }).pipe(retain(stage === "prod"));
  }
);
