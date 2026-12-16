import { getRequestEvent } from "$app/server";
import {
  error,
  isHttpError,
  isRedirect,
  isValidationError,
  type RequestEvent,
} from "@sveltejs/kit";
import { Cause, Effect, Exit, Match } from "effect";
import type { SqlClient } from "effect/sql";

import type { AppConfig } from "./config";
import {
  InvalidRequest,
  MisdirectedRequest,
  NotFound,
  StorageError,
  Unauthorized,
  type AppError,
} from "./errors";
import { requestLayer } from "./layer";
import type { Auth } from "./services/auth";
import type { AuthGuard } from "./services/auth-guard";
import type { Blobs } from "./services/blobs";
import type { Files } from "./services/files";
import type { GrantSecrets } from "./services/grant-secrets";
import type { Indexing } from "./services/indexing";
import type { Lifecycle } from "./services/lifecycle";
import type { Search } from "./services/search";
import type { Embedder, VectorIndex } from "./services/semantic";
import type { Sites } from "./services/sites";
import type { Tags } from "./services/tags";

export type AppServices =
  | SqlClient.SqlClient
  | AppConfig
  | AuthGuard
  | Auth
  | Blobs
  | Files
  | Search
  | Sites
  | Tags
  | Embedder
  | VectorIndex
  | Indexing
  | Lifecycle
  | GrantSecrets;

export const isAppError = (failure: unknown): failure is AppError =>
  failure instanceof InvalidRequest ||
  failure instanceof MisdirectedRequest ||
  failure instanceof Unauthorized ||
  failure instanceof NotFound ||
  failure instanceof StorageError;

const throwAppError = (failure: AppError, cause: Cause.Cause<unknown>): never =>
  Match.value(failure).pipe(
    Match.tag("InvalidRequest", (value) => error(value.status, value.message)),
    Match.tag("MisdirectedRequest", (value) => error(421, value.message)),
    Match.tag("Unauthorized", (value) => error(401, value.message)),
    Match.tag("NotFound", () => error(404, "Not found")),
    Match.tag("StorageError", (value) => {
      console.error(
        JSON.stringify({
          message: "storage operation failed",
          operation: value.operation,
          cause: Cause.pretty(cause),
        })
      );

      return error(502, "Storage unavailable");
    }),
    Match.exhaustive
  );

const throwCauseAsHttp = (cause: Cause.Cause<unknown>): never => {
  const dieDefects = cause.reasons
    .filter(Cause.isDieReason)
    .map((reason) => reason.defect);

  // SvelteKit's own control-flow objects always take precedence.
  for (const defect of dieDefects) {
    if (
      isHttpError(defect) ||
      isRedirect(defect) ||
      isValidationError(defect)
    ) {
      throw defect;
    }
  }

  // A genuine unexpected defect (a real bug) must win a 500 over an
  // app-error that merely escaped as a defect — otherwise a concurrent
  // bug could be masked by another fiber's misplaced 4xx.
  if (dieDefects.some((defect) => !isAppError(defect))) {
    console.error(
      JSON.stringify({
        message: "unhandled Effect defect",
        cause: Cause.pretty(cause),
      })
    );
    error(500, "Internal error");
  }

  // Every die is an app error thrown synchronously inside a generator
  // (a call-site bug — it should be yielded). Map the first to its
  // intended status so the client isn't handed a blanket 500, and log it.
  const appDefect = dieDefects.find(isAppError);

  if (appDefect) {
    console.error(
      JSON.stringify({
        message: "app error thrown as defect (should be yielded)",
        tag: appDefect._tag,
        cause: Cause.pretty(cause),
      })
    );

    return throwAppError(appDefect, cause);
  }

  for (const reason of cause.reasons) {
    if (!Cause.isFailReason(reason)) continue;
    const failure = reason.error;

    if (!isAppError(failure)) continue;

    return throwAppError(failure, cause);
  }

  console.error(
    JSON.stringify({
      message: "unhandled Effect cause",
      cause: Cause.pretty(cause),
    })
  );
  error(500, "Internal error");
};

const runWithEvent = async <A, E>(
  event: RequestEvent,
  program: Effect.Effect<A, E, AppServices>
) => {
  const env = event.platform?.env;

  if (!env) error(500, "Cloudflare bindings unavailable");

  const exit = await Effect.runPromiseExit(
    program.pipe(Effect.provide(requestLayer(env)))
  );

  if (Exit.isSuccess(exit)) return exit.value;

  return throwCauseAsHttp(exit.cause);
};

export const runEdge = <A, E>(program: Effect.Effect<A, E, AppServices>) => {
  const event = getRequestEvent();

  return runWithEvent(event, program);
};

export const runEdgeWithEvent = runWithEvent;
export const handleCause = throwCauseAsHttp;

export const runWorkerProgram = async <A, E>(
  env: Env,
  program: Effect.Effect<A, E, AppServices>
) => {
  const exit = await Effect.runPromiseExit(
    program.pipe(Effect.provide(requestLayer(env)))
  );

  if (Exit.isSuccess(exit)) return exit.value;
  throw new Error(Cause.pretty(exit.cause));
};
