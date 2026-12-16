import { clearBrowserSession } from "$lib/server/auth-browser";
import { runEdge } from "$lib/server/edge";
import { InvalidRequest } from "$lib/server/errors";
import { Auth, authorizeWriteRequest } from "$lib/server/services/auth";
import { Effect } from "effect";

import type { RequestHandler } from "./$types";

// Sign out everywhere: drops every dashboard session and cancels any
// in-flight device authorizations. API keys are left alone — revoke
// those individually so a stolen browser session cannot brick the CLI.
export const DELETE: RequestHandler = ({ cookies, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      if (request.headers.get("origin") !== url.origin) {
        return yield* new InvalidRequest({
          status: 403,
          message: "The request origin is not allowed",
        });
      }

      const auth = yield* Auth;
      yield* authorizeWriteRequest(auth, request, url, cookies);
      const revoked = yield* auth.revokeAllSessions;
      clearBrowserSession(cookies);

      return Response.json(
        { revoked },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    })
  );
