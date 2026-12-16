import {
  activeCapabilities,
  codeModeProjection,
} from "$lib/server/capabilities/runtime";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
  const origin = url.origin;

  const toolRows = activeCapabilities
    .map(({ contract }) => {
      const fields = Object.keys(contract.input.fields);
      const inputSummary = fields.length === 0 ? "none" : fields.join(", ");
      const method = contract.http?.method ?? "POST";
      const path = contract.http?.path ?? `/api/capabilities/${contract.name}`;

      return `| \`${method} ${path}\` | ${contract.description} | ${inputSummary} |`;
    })
    .join("\n");

  const markdown = [
    "# tdrive",
    "",
    "> Personal Cloudflare file drive and static site publisher built on the Rat Stack: Effect 4, Alchemy infrastructure as effects, removable cartridges, and one typed contract projected to HTTP, MCP, RPC, CLI, and Code Mode.",
    "",
    "## Tools",
    "",
    `${activeCapabilities.length} capabilities over HTTP, MCP, RPC, and CLI. Code mode supports ${codeModeProjection.catalog.length} read-only capabilities.`,
    "",
    "| Tool | What it does | Inputs |",
    "| --- | --- | --- |",
    toolRows,
    "",
    "## Connect",
    "",
    `- **HTTP:** \`POST ${origin}/api/capabilities/<name>\` with a JSON body and \`Authorization: Bearer <api-key>\`. Full schemas: [${origin}/openapi.json](${origin}/openapi.json).`,
    `- **MCP:** \`POST ${origin}/mcp\` (Protocol 2026-07-28 stateless JSON-RPC 2.0 + backward-compatible \`initialize\`).`,
    `- **RPC:** \`POST ${origin}/rpc\` with \`{"name":"listFiles","payload":{}}\`.`,
    `- **Code Mode:** \`POST ${origin}/api/execute\` with \`{"code":"return await tools.whoami({})"}\` (read-only capabilities only).`,
    `- **Discovery:** [/.well-known/mcp.json](${origin}/.well-known/mcp.json), [/.well-known/api-catalog](${origin}/.well-known/api-catalog), [/.well-known/ai-catalog.json](${origin}/.well-known/ai-catalog.json), [/spec/telemetry.json](${origin}/spec/telemetry.json).`,
    "",
  ].join("\n");

  return new Response(markdown, {
    headers: {
      "Cache-Control": "public, max-age=60",
      "Content-Type": "text/markdown; charset=utf-8",
    },
  });
};
