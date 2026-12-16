import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { GET as getAiCatalog } from "../../../routes/.well-known/ai-catalog.json/+server";
import { GET as getApiCatalog } from "../../../routes/.well-known/api-catalog/+server";
import { GET as getMcpCard } from "../../../routes/.well-known/mcp.json/+server";
import { POST as postCapability } from "../../../routes/api/capabilities/[name]/+server";
import { POST as postExecute } from "../../../routes/api/execute/+server";
import { GET as getLlmsTxt } from "../../../routes/llms.txt/+server";
import { GET as getOpenApi } from "../../../routes/openapi.json/+server";
import { POST as postRpc } from "../../../routes/rpc/+server";
import { GET as getTelemetry } from "../../../routes/spec/telemetry.json/+server";
import { login } from "../test/helpers";
import {
  call,
  createRouteContext,
  type RouteTestContext,
} from "../test/route-context";

let context: RouteTestContext | undefined;

const setup = async () => {
  if (!context) {
    context = await createRouteContext();
    await login(context);
  }

  return context;
};

describe("Rat Stack surfaces and agent front door", () => {
  it("serves llms.txt, OpenAPI, discovery cards, and epistemic telemetry", async () => {
    const ctx = await setup();

    const llms = await call(getLlmsTxt, ctx.event({ path: "/llms.txt" }));
    expect(llms.status).toBe(200);
    const llmsBody = await llms.text();
    expect(llmsBody).toContain("# tdrive");
    expect(llmsBody).toContain("/api/capabilities/whoami");
    expect(llmsBody).toContain("/api/execute");

    const openApi = await call(
      getOpenApi,
      ctx.event({ path: "/openapi.json" })
    );

    expect(openApi.status).toBe(200);

    const openApiJson = Schema.decodeUnknownSync(
      Schema.Struct({
        openapi: Schema.String,
        paths: Schema.Record(Schema.String, Schema.Json),
      })
    )(await openApi.json());

    expect(openApiJson.openapi).toBe("3.1.0");
    expect(openApiJson.paths["/api/capabilities/listFiles"]).toBeDefined();

    const mcpCard = await call(
      getMcpCard,
      ctx.event({ path: "/.well-known/mcp.json" })
    );

    expect(mcpCard.status).toBe(200);

    const apiCatalog = await call(
      getApiCatalog,
      ctx.event({ path: "/.well-known/api-catalog" })
    );

    expect(apiCatalog.status).toBe(200);

    const aiCatalog = await call(
      getAiCatalog,
      ctx.event({ path: "/.well-known/ai-catalog.json" })
    );

    expect(aiCatalog.status).toBe(200);

    const telemetry = await call(
      getTelemetry,
      ctx.event({ path: "/spec/telemetry.json" })
    );

    expect(telemetry.status).toBe(200);

    const telemetryJson = Schema.decodeUnknownSync(
      Schema.Struct({
        conformanceVectors: Schema.Struct({
          authority: Schema.Int,
          verdict: Schema.Int,
        }),
      })
    )(await telemetry.json());

    expect(telemetryJson.conformanceVectors).toEqual({
      authority: 858,
      verdict: 112,
    });
  });

  it("executes capabilities equivalently over HTTP, RPC, and read-only Code Mode (L1/L2)", async () => {
    const ctx = await setup();

    const httpWho = await call(
      postCapability,
      ctx.event({
        body: "{}",
        method: "POST",
        params: { name: "whoami" },
        path: "/api/capabilities/whoami",
      })
    );

    expect(httpWho.status).toBe(200);

    const httpWhoJson = Schema.decodeUnknownSync(
      Schema.Struct({ kind: Schema.String, scope: Schema.String })
    )(await httpWho.json());

    expect(httpWhoJson.kind).toBe("session");

    const rpcWho = await call(
      postRpc,
      ctx.event({
        body: JSON.stringify({ name: "whoami", payload: {} }),
        method: "POST",
        path: "/rpc",
      })
    );

    expect(rpcWho.status).toBe(200);

    const rpcWhoJson = Schema.decodeUnknownSync(
      Schema.Struct({
        ok: Schema.Boolean,
        result: Schema.Struct({ kind: Schema.String }),
      })
    )(await rpcWho.json());

    expect(rpcWhoJson.ok).toBe(true);
    expect(rpcWhoJson.result.kind).toBe("session");

    const cmRes = await call(
      postExecute,
      ctx.event({
        body: JSON.stringify({
          code: "const me = await tools.whoami({}); return me.kind;",
        }),
        method: "POST",
        path: "/api/execute",
      })
    );

    expect(cmRes.status).toBe(200);

    const cmJson = Schema.decodeUnknownSync(
      Schema.Struct({
        result: Schema.String,
        toolCalls: Schema.Array(Schema.String),
      })
    )(await cmRes.json());

    expect(cmJson.result).toBe("session");
    expect(cmJson.toolCalls).toEqual(["whoami"]);

    const cmWrite = await call(
      postExecute,
      ctx.event({
        body: JSON.stringify({
          code: 'return await tools.createTag({ name: "blocked" });',
        }),
        method: "POST",
        path: "/api/execute",
      })
    );

    expect(cmWrite.status).toBe(422);

    const feedback = await call(
      postCapability,
      ctx.event({
        body: JSON.stringify({
          actual: "ok",
          expected: "ok",
          kind: "conformance",
          subject: "surface-check",
        }),
        method: "POST",
        params: { name: "send_feedback" },
        path: "/api/capabilities/send_feedback",
      })
    );

    expect(feedback.status).toBe(200);
  });
});
