import * as Cloudflare from "@alchemy.run/cloudflare";
import { declareAuthGuardKv } from "@tdrive/auth/infra";
import { declareBucket } from "@tdrive/blobs/infra";
import { declareDatabase } from "@tdrive/database/infra";
import { declareFeedbackResources } from "@tdrive/feedback/infra";
import { declareVectorizeIndex } from "@tdrive/semantic/infra";
import { declareSitesResources } from "@tdrive/sites/infra";
import { declareThumbnailBindings } from "@tdrive/thumbnails/infra";
import * as Alchemy from "alchemy";
import { retain } from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import { localState } from "alchemy/State";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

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
    state: localState(),
  },
  Effect.gen(function* declareTdriveStack() {
    const stage = yield* Stage;
    const dev = yield* Alchemy.ALCHEMY_DEV;

    const dashboardOrigin = yield* Config.String("DASHBOARD_ORIGIN").pipe(
      Config.withDefault("http://localhost:5173")
    );

    const contentOrigin = yield* Config.String("CONTENT_ORIGIN").pipe(
      Config.withDefault("http://localhost:5174")
    );

    const db = yield* declareDatabase("TdriveDb");
    const bucket = yield* declareBucket("TdriveBucket");
    const authGuard = yield* declareAuthGuardKv("AuthGuardKv");
    const vectorize = yield* declareVectorizeIndex("TdriveVectorize");
    const thumbnails = yield* declareThumbnailBindings();
    const sites = yield* declareSitesResources();
    const feedback = yield* declareFeedbackResources();

    const web = yield* Cloudflare.Website.SvelteKit("TdriveWeb", {
      compatibility: {
        date: "2026-07-27",
        flags: ["nodejs_compat", "global_fetch_strictly_public"],
      },
      crons: ["*/5 * * * *"],
      env: {
        AUTH_GUARD: authGuard,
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
      rootDir: "../web",
    }).pipe(retain(stage === "prod"));

    const landing = yield* Cloudflare.Website.StaticSite("TdriveSite", {
      command: "true",
      cwd: "../site",
      outdir: "public",
    }).pipe(retain(stage === "prod"));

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
