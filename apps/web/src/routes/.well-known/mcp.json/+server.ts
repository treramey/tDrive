import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) =>
  Response.json(
    {
      authentication: { schemes: ["bearer"] },
      endpoint: `${url.origin}/mcp`,
      name: "tdrive",
      protocolVersions: ["2026-07-28", "2025-11-25", "2024-11-05"],
      version: "0.1.0",
    },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
