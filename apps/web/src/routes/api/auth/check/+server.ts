import { runEdge } from "$lib/server/edge";
import { Auth, authorizeRequest } from "$lib/server/services/auth";
import { Effect } from "effect";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ cookies, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      yield* authorizeRequest(auth, request, url, cookies);

      return Response.json({ ok: true as const });
    })
  );
