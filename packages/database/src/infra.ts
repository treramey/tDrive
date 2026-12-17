import * as Cloudflare from "@alchemy.run/cloudflare";
import { adopt } from "alchemy/AdoptPolicy";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";

export const declareDatabase = Effect.fn("DatabaseCartridge.declare")(
  function* declareDatabase(id = "TdriveDb") {
    const stage = yield* Stage;
    const isProd = stage === "prod";

    return yield* Cloudflare.D1.Database(
      String(id),
      isProd
        ? {
            migrations: "../web/migrations",
            name: "adrive-production",
            primaryLocationHint: "wnam",
          }
        : {
            migrations: "../web/migrations",
            primaryLocationHint: "wnam",
          }
    ).pipe(adopt(isProd), retain(isProd));
  }
);
