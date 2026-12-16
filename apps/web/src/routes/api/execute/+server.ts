import { SESSION_COOKIE } from "$lib/server/auth-policy";
import {
  buildCapabilityLayer,
  codeModeProjection,
} from "$lib/server/capabilities/runtime";
import { requestLayer } from "$lib/server/layer";
import { Auth } from "$lib/server/services/auth";
import { ExecuteInput } from "@tdrive/capability";
import { Cause, Effect, Exit, Schema } from "effect";

import type { RequestHandler } from "./$types";

export const POST: RequestHandler = async (event) => {
  const env = event.platform?.env;

  if (env === undefined) {
    return Response.json(
      { error: "Cloudflare bindings unavailable" },
      { status: 500 }
    );
  }

  const rawText = await event.request.text();

  const decodedExit = await Effect.runPromiseExit(
    Schema.decodeEffect(Schema.fromJsonString(ExecuteInput))(rawText)
  );

  if (Exit.isFailure(decodedExit)) {
    return Response.json(
      {
        error: "ValidationError",
        message: "Expected JSON body with string `code`",
      },
      { status: 400 }
    );
  }

  const sessionToken = event.cookies.get(SESSION_COOKIE);

  const credential = await Effect.runPromise(
    Effect.gen(function* authorizeExecute() {
      const auth = yield* Auth;

      return yield* auth.authorize({
        authorization: event.request.headers.get("authorization"),
        method: event.request.method,
        origin: event.request.headers.get("origin"),
        requestOrigin: event.url.origin,
        sessionToken,
      });
    }).pipe(
      Effect.provide(requestLayer(env)),
      Effect.orElseSucceed(() => null)
    )
  );

  if (credential === null) {
    return Response.json(
      { error: "AuthorizationDenied", message: "Authentication is required" },
      { status: 401 }
    );
  }

  const exit = await Effect.runPromiseExit(
    codeModeProjection
      .execute(decodedExit.value)
      .pipe(Effect.provide(buildCapabilityLayer(env, credential)))
  );

  if (Exit.isSuccess(exit)) {
    return Response.json(exit.value, {
      headers: { "Cache-Control": "private, no-store" },
      status: 200,
    });
  }

  const failure = Cause.squash(exit.cause);

  return Response.json(
    failure instanceof Object
      ? failure
      : {
          error: "ExecuteError",
          kind: "runtime",
          logs: [],
          message: String(failure),
          toolCalls: [],
          truncated: false,
        },
    { headers: { "Cache-Control": "private, no-store" }, status: 422 }
  );
};
