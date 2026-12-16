import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) =>
  Response.json(
    {
      codeMode: `${url.origin}/api/execute`,
      conformanceTelemetry: `${url.origin}/spec/telemetry.json`,
      llmsTxt: `${url.origin}/llms.txt`,
      mcp: `${url.origin}/mcp`,
      name: "tdrive",
      openapi: `${url.origin}/openapi.json`,
      rpc: `${url.origin}/rpc`,
      version: "0.1.0",
    },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
