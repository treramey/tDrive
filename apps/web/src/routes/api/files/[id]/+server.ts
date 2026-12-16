import { validateExpiration } from "$lib/server/auth-policy";
import { AppConfig } from "$lib/server/config";
import { runEdge, runEdgeWithEvent, runWorkerProgram } from "$lib/server/edge";
import { InvalidRequest } from "$lib/server/errors";
import { parsePageSize } from "$lib/server/list-cursor";
import { decodeJson } from "$lib/server/request-json";
import {
  Auth,
  authorizeRequest,
  authorizeWriteRequest,
} from "$lib/server/services/auth";
import { Files } from "$lib/server/services/files";
import { Indexing } from "$lib/server/services/indexing";
import { Tags } from "$lib/server/services/tags";
import { FileMutationSchema } from "@tdrive/core";
import { Effect, Match } from "effect";

import type { RequestHandler } from "./$types";

const readMutation = (request: Request) =>
  decodeJson(request, FileMutationSchema, "File mutation is invalid");

export const GET: RequestHandler = ({ cookies, params, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      const files = yield* Files;
      const tags = yield* Tags;
      const indexing = yield* Indexing;
      const config = yield* AppConfig;
      yield* authorizeRequest(auth, request, url, cookies);

      // File detail, tag list, and indexing status are independent D1
      // reads; run them concurrently like the list and search routes.
      const [detail, tagList, semantic] = yield* Effect.all(
        [
          files.detail(params.id, {
            cursor: url.searchParams.get("versionsCursor"),
            limit: yield* Effect.try({
              try: () =>
                parsePageSize(url.searchParams.get("versionsLimit"), 50, 200),
              catch: (cause) =>
                cause instanceof InvalidRequest
                  ? cause
                  : new InvalidRequest({
                      status: 400,
                      message: "Page size is invalid",
                    }),
            }),
          }),
          tags.list,
          indexing.status,
        ],
        { concurrency: "unbounded" }
      );

      return Response.json({
        ...detail,
        availableTags: tagList,
        contentOrigin: config.contentOrigin,
        maxUploadBytes: config.maxUploadBytes,
        semanticEnabled: semantic.enabled,
      });
    })
  );

export const PATCH: RequestHandler = async (event) => {
  const { cookies, params, request, url } = event;

  const output = await runEdgeWithEvent(
    event,
    Effect.gen(function* () {
      const auth = yield* Auth;
      const files = yield* Files;
      const indexing = yield* Indexing;
      yield* authorizeWriteRequest(auth, request, url, cookies);
      const mutation = yield* readMutation(request);

      const result = yield* Match.value(mutation).pipe(
        Match.when({ action: "visibility" }, (input) =>
          files.setVisibility(params.id, input.public)
        ),
        Match.when({ action: "trash" }, () => files.trash(params.id)),
        Match.when({ action: "restore" }, () => files.restore(params.id)),
        Match.when({ action: "expiration" }, (input) =>
          Effect.try({
            try: () => validateExpiration(input.expiresAt),
            catch: (cause) =>
              cause instanceof InvalidRequest
                ? cause
                : new InvalidRequest({
                    status: 400,
                    message: "Expiration is invalid",
                  }),
          }).pipe(
            Effect.flatMap((expiresAt) =>
              files.setExpiration(params.id, expiresAt)
            )
          )
        ),
        Match.when({ action: "rename" }, (input) =>
          files.rename(params.id, input.displayName)
        ),
        Match.when({ action: "restore-version" }, (input) =>
          files.restoreVersion(params.id, input.version)
        ),
        Match.when({ action: "purge" }, () =>
          files.schedulePurgeNow(params.id)
        ),
        Match.when({ action: "reindex" }, () =>
          indexing.enqueue(params.id).pipe(
            Effect.andThen(files.detail(params.id)),
            Effect.map((detail) => ({ file: detail.file, forcedPublic: false }))
          )
        ),
        Match.exhaustive
      );

      return {
        reindex:
          mutation.action === "reindex" ||
          mutation.action === "rename" ||
          mutation.action === "restore-version",
        purge: mutation.action === "purge",
        response: Response.json(result),
      };
    })
  );

  if (output.reindex && event.platform) {
    event.platform.ctx.waitUntil(
      runWorkerProgram(
        event.platform.env,
        Effect.gen(function* () {
          const indexing = yield* Indexing;
          yield* indexing.process(params.id);
        })
      )
    );
  }

  if (output.purge && event.platform) {
    event.platform.ctx.waitUntil(
      runWorkerProgram(
        event.platform.env,
        Effect.gen(function* () {
          const files = yield* Files;
          yield* files.sweepPurges(1);
        })
      )
    );
  }

  return output.response;
};
