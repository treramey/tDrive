import { runEdge } from "$lib/server/edge";
import { decodeJson } from "$lib/server/request-json";
import { Auth, authorizeWriteRequest } from "$lib/server/services/auth";
import { Tags } from "$lib/server/services/tags";
import { TagUpdateSchema } from "@tdrive/core";
import { Effect } from "effect";

import type { RequestHandler } from "./$types";

const readUpdate = (request: Request) =>
  decodeJson(request, TagUpdateSchema, "Tag update is invalid");

export const PATCH: RequestHandler = ({ cookies, params, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      const tags = yield* Tags;
      yield* authorizeWriteRequest(auth, request, url, cookies);

      const tag = yield* readUpdate(request).pipe(
        Effect.flatMap((input) => tags.update(params.id, input))
      );

      return Response.json({ tag });
    })
  );

export const DELETE: RequestHandler = ({ cookies, params, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      const tags = yield* Tags;
      yield* authorizeWriteRequest(auth, request, url, cookies);
      yield* tags.remove(params.id);

      return new Response(null, { status: 204 });
    })
  );
