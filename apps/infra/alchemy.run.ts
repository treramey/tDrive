import * as Cloudflare from "@alchemy.run/cloudflare";
import { declareAuthGuardKv } from "@tdrive/auth/infra";
import { declareBucket } from "@tdrive/blobs/infra";
import { declareDatabase } from "@tdrive/database/infra";
import { declareFeedbackResources } from "@tdrive/feedback/infra";
import { declareVectorizeIndex } from "@tdrive/semantic/infra";
import { declareSitesResources } from "@tdrive/sites/infra";
import { declareThumbnailBindings } from "@tdrive/thumbnails/infra";
import * as Alchemy from "alchemy";
import { adopt } from "alchemy/AdoptPolicy";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

import { tdriveState } from "./src/state-store.js";

export interface TdriveBoundResources {
  readonly authGuardKvId: Alchemy.Output<string>;
  readonly bucketName: Alchemy.Output<string>;
  readonly databaseId: Alchemy.Output<string>;
  readonly feedbackStorage: string;
  readonly siteRoutePrefix: string;
  readonly thumbnailBinding: string;
  readonly vectorizeIndexName: Alchemy.Output<string>;
}

export const verifyRequiredBindings = (
  bindings: TdriveBoundResources
): TdriveBoundResources => bindings;

export const TdriveStack = Alchemy.Stack(
  "Tdrive",
  {
    providers: Cloudflare.providers(),
    state: tdriveState(),
  },
  Effect.gen(function* declareTdriveStack() {
    const stage = yield* Stage;
    const isProd = stage === "prod";
    const dev = yield* Alchemy.ALCHEMY_DEV;

    const dashboardOrigin = yield* Config.String("DASHBOARD_ORIGIN").pipe(
      Config.withDefault(
        isProd ? "https://drive.trevors.link" : "http://localhost:5173"
      )
    );

    const contentOrigin = yield* Config.String("CONTENT_ORIGIN").pipe(
      Config.withDefault(
        isProd ? "https://files.trevors.link" : "http://localhost:5174"
      )
    );

    const db = yield* declareDatabase("TdriveDb");
    const bucket = yield* declareBucket("TdriveBucket");
    const authGuard = yield* declareAuthGuardKv("AuthGuardKv");
    const vectorize = yield* declareVectorizeIndex("TdriveVectorize");
    const thumbnails = yield* declareThumbnailBindings();
    const sites = yield* declareSitesResources();
    const feedback = yield* declareFeedbackResources();

    const webBase = {
      assets: "../web/.svelte-kit/cloudflare",
      bundle: false,
      compatibility: {
        date: "2026-07-27",
        flags: ["nodejs_compat", "global_fetch_strictly_public"],
      },
      crons: ["*/5 * * * *"],
      env: {
        AI: Cloudflare.Workers.AI(),
        AUTH_GUARD: authGuard,
        BROWSER: Cloudflare.Workers.Browser(),
        BUCKET: bucket,
        CONTENT_ORIGIN: contentOrigin,
        DASHBOARD_ORIGIN: dashboardOrigin,
        DB: db,
        EMBEDDING_DIMENSIONS: "384",
        EMBEDDING_MODEL: "@cf/baai/bge-small-en-v1.5",
        EMBEDDING_POOLING: "cls",
        MAX_TOTAL_BYTES: "107374182400",
        MAX_UPLOAD_BYTES: "99614720",
        SEMANTIC_SEARCH: dev ? "auto" : "required",
        VECTORIZE: vectorize,
      },
      main: "../web/.svelte-kit/cloudflare/_worker.js",
      observability: {
        enabled: true,
        logs: { enabled: true, headSamplingRate: 1, invocationLogs: true },
        traces: { enabled: true, headSamplingRate: 0.01 },
      },
    };

    const web = yield* Cloudflare.Worker(
      "TdriveWeb",
      isProd
        ? {
            ...webBase,
            domain: {
              aliases: ["files.trevors.link"],
              name: "drive.trevors.link",
            },
            name: "adrive-production",
            placement: { mode: "smart" as const },
          }
        : webBase
    ).pipe(adopt(isProd), retain(isProd));

    const landing = yield* Cloudflare.Worker(
      "TdriveSite",
      isProd
        ? {
            assets: "../site/public",
            compatibility: { date: "2026-07-27" },
            domain: "tdrive.trevors.link",
            name: "adrive-site",
          }
        : {
            assets: "../site/public",
            compatibility: { date: "2026-07-27" },
          }
    ).pipe(adopt(isProd), retain(isProd));

    const verified = verifyRequiredBindings({
      authGuardKvId: authGuard.namespaceId,
      bucketName: bucket.bucketName,
      databaseId: db.databaseId,
      feedbackStorage: feedback.storage,
      siteRoutePrefix: sites.routePrefix,
      thumbnailBinding: thumbnails.browserBindingName,
      vectorizeIndexName: vectorize.indexName,
    });

    return {
      ...verified,
      landingUrl: landing.url,
      webUrl: web.url,
    };
  })
);

export default TdriveStack;
