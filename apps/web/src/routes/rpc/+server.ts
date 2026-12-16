import { SESSION_COOKIE } from "$lib/server/auth-policy";
import {
  activeCapabilities,
  buildCapabilityLayer,
} from "$lib/server/capabilities/runtime";
import { requestLayer } from "$lib/server/layer";
import { Auth } from "$lib/server/services/auth";
import { CurrentSurface } from "@tdrive/capability";
import { Cause, Effect, Exit, Schema } from "effect";

import type { RequestHandler } from "./$types";

const RpcEnvelope = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.String,
    payload: Schema.optional(Schema.Unknown),
  })
);

export const POST: RequestHandler = async (event) => {
  const env = event.platform?.env;

  if (env === undefined) {
    return Response.json(
      { error: "Cloudflare bindings unavailable" },
      { status: 500 }
    );
  }

  const rawText = await event.request.text();

  const envelopeExit = await Effect.runPromiseExit(
    Schema.decodeEffect(RpcEnvelope)(rawText)
  );

  if (Exit.isFailure(envelopeExit)) {
    return Response.json({ error: "Invalid RPC envelope" }, { status: 400 });
  }

  const { name, payload } = envelopeExit.value;
  const capability = activeCapabilities.find((c) => c.contract.name === name);

  if (capability === undefined) {
    return Response.json(
      { error: `Unknown RPC method: ${name}` },
      { status: 404 }
    );
  }

  const sessionToken = event.cookies.get(SESSION_COOKIE);

  const credential = await Effect.runPromise(
    Effect.gen(function* authorizeRpc() {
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

  const inputExit = await Effect.runPromiseExit(
    Schema.decodeUnknownEffect(capability.contract.input)(payload ?? {})
  );

  if (Exit.isFailure(inputExit)) {
    return Response.json({ error: "Invalid RPC payload" }, { status: 400 });
  }

  // SAFETY: inputExit.value was validated against capability.contract.input.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Heterogeneous RPC dispatch restores input after runtime decoding.
  const run = capability.handler as (
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Heterogeneous RPC dispatch passes validated payload.
    input: unknown
  ) => Effect.Effect<unknown, unknown, unknown>;

  // SAFETY: buildCapabilityLayer provides every service required by activeCapabilities.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Heterogeneous capability requirements are satisfied by buildCapabilityLayer.
  const provided = run(inputExit.value).pipe(
    Effect.provideService(CurrentSurface, "rpc"),
    Effect.provide(buildCapabilityLayer(env, credential))
  ) as Effect.Effect<unknown, unknown>;

  const exit = await Effect.runPromiseExit(provided);

  if (Exit.isSuccess(exit)) {
    return Response.json(
      { ok: true, result: exit.value },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const failure = Cause.squash(exit.cause);

  return Response.json(
    { error: failure instanceof Object ? failure : String(failure), ok: false },
    { headers: { "Cache-Control": "private, no-store" }, status: 422 }
  );
};
