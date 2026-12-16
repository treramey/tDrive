import { SESSION_COOKIE } from "$lib/server/auth-policy";
import {
  buildCapabilityLayer,
  httpProjection,
} from "$lib/server/capabilities/runtime";
import { requestLayer } from "$lib/server/layer";
import { Auth } from "$lib/server/services/auth";
import { Effect, Option, Schema } from "effect";

import type { RequestHandler } from "./$types";

const dispatchCapability = async (
  event: Parameters<RequestHandler>[0],
  rawInput: typeof Schema.Json.Type
) => {
  const env = event.platform?.env;

  if (env === undefined) {
    return Response.json(
      { error: "Cloudflare bindings unavailable" },
      { status: 500 }
    );
  }

  const sessionToken = event.cookies.get(SESSION_COOKIE);

  const authResult = await Effect.runPromise(
    Effect.gen(function* authorizeRequest() {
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

  const outcome = await Effect.runPromise(
    httpProjection
      .dispatch(event.params.name, rawInput)
      .pipe(Effect.provide(buildCapabilityLayer(env, authResult)))
  );

  return Response.json(outcome.body, {
    headers: { "Cache-Control": "private, no-store" },
    status: outcome.status,
  });
};

export const GET: RequestHandler = (event) => dispatchCapability(event, {});

export const POST: RequestHandler = async (event) => {
  const text = await event.request.text();

  if (text.trim() === "") {
    return dispatchCapability(event, {});
  }

  const parsed = Schema.decodeOption(Schema.fromJsonString(Schema.Json))(text);

  if (Option.isNone(parsed)) {
    return Response.json(
      { error: "ValidationError", message: "Invalid JSON body" },
      { status: 400 }
    );
  }

  return dispatchCapability(event, parsed.value);
};
