import { httpProjection } from "$lib/server/capabilities/runtime";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = () =>
  Response.json(httpProjection.openApi, {
    headers: { "Cache-Control": "public, max-age=60" },
  });
