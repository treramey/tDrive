import type { RequestEvent } from "@sveltejs/kit";
import { Effect } from "effect";

import { Auth } from "../services/auth";
import {
  authorizeMcp,
  mcpAuthFailureResponse,
  mcpUnauthorizedResponse,
} from "./auth";
import { runMcp } from "./run";
import { executeProjectedMcpRpc } from "./server";

export const mcpAllowedHostnames = (dashboardOrigin: string) => {
  const hostname = new URL(dashboardOrigin).hostname;

  return [...new Set([hostname, "localhost", "127.0.0.1"])];
};

const isAllowedHost = (request: Request, allowed: readonly string[]) => {
  const hostHeader = request.headers.get("host");

  if (hostHeader !== null) {
    const hostname = hostHeader.split(":")[0]?.toLowerCase() ?? "";

    if (!allowed.includes(hostname)) {
      return false;
    }
  }

  const originHeader = request.headers.get("origin");

  if (originHeader !== null) {
    try {
      const originHost = new URL(originHeader).hostname.toLowerCase();

      if (!allowed.includes(originHost)) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
};

export const handleMcpRequest = async (event: RequestEvent) => {
  const env = event.platform?.env;
  const ctx = event.platform?.ctx;

  if (!env || !ctx) {
    return new Response("Cloudflare bindings unavailable", { status: 500 });
  }

  const allowed = mcpAllowedHostnames(env.DASHBOARD_ORIGIN);

  if (!isAllowedHost(event.request, allowed)) {
    return Response.json(
      { error: "Host or Origin not allowed" },
      { status: 403 }
    );
  }

  if (event.request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Headers":
          "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method",
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      },
      status: 204,
    });
  }

  const authorized = await runMcp(
    env,
    Effect.gen(function* authorizeMcpCall() {
      const auth = yield* Auth;

      return yield* authorizeMcp(auth, event.request, event.url);
    })
  );

  if (!authorized.ok) {
    return authorized.status === 401
      ? mcpUnauthorizedResponse(authorized.message)
      : mcpAuthFailureResponse(authorized.message, authorized.status);
  }

  if (event.request.method !== "POST") {
    return Response.json({ error: "Method Not Allowed" }, { status: 405 });
  }

  const rawBody = await event.request.text();

  const protocolHeader =
    event.request.headers.get("mcp-protocol-version") ?? undefined;

  const reply = await Effect.runPromise(
    executeProjectedMcpRpc(env, authorized.value, rawBody, protocolHeader).pipe(
      Effect.catch((err) => Effect.succeed(err))
    )
  );

  return Response.json(reply, {
    headers: {
      "Cache-Control": "private, no-store",
      "MCP-Protocol-Version": protocolHeader ?? "2026-07-28",
    },
  });
};
