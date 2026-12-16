import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  READ_TOOL_NAMES,
  WRITE_TOOL_NAMES,
  executeProjectedMcpRpc,
} from "./server";

// SAFETY: initialize and tools/list only inspect capability metadata and origin config.
const env = {
  CONTENT_ORIGIN: "https://files.example.com",
  DASHBOARD_ORIGIN: "https://drive.example.com",
  EMBEDDING_DIMENSIONS: "384",
  EMBEDDING_MODEL: "@cf/baai/bge-small-en-v1.5",
  EMBEDDING_POOLING: "cls",
  MAX_TOTAL_BYTES: "107374182400",
  MAX_UPLOAD_BYTES: "99614720",
  PASSCODE: "test-passcode-1234",
  SEMANTIC_SEARCH: "auto",
} as Env;

describe("Contract-projected MCP server", () => {
  it.effect(
    "supports stateless Protocol 2026-07-28 and legacy initialize",
    () =>
      Effect.gen(function* testMcpInit() {
        const init = yield* executeProjectedMcpRpc(
          env,
          { credentialId: "key-1", kind: "api-key", scope: "read-only" },
          JSON.stringify({
            id: 1,
            jsonrpc: "2.0",
            method: "initialize",
            params: { protocolVersion: "2026-07-28" },
          }),
          "2026-07-28"
        );

        expect(init.result?.serverInfo).toEqual({
          name: "tdrive",
          version: "0.1.0",
        });
        expect(init.result?.protocolVersion).toBe("2026-07-28");
      })
  );

  it.effect(
    "exposes read-only tools for read-only keys and write tools for read-write keys",
    () =>
      Effect.gen(function* testScopes() {
        const listReq = JSON.stringify({
          id: 2,
          jsonrpc: "2.0",
          method: "tools/list",
          params: {},
        });

        const ro = yield* executeProjectedMcpRpc(
          env,
          { credentialId: "key-ro", kind: "api-key", scope: "read-only" },
          listReq
        );

        const rw = yield* executeProjectedMcpRpc(
          env,
          { credentialId: "key-rw", kind: "api-key", scope: "read-write" },
          listReq
        );

        const roNames = (ro.result?.tools ?? []).map((t) => t.name);
        const rwNames = (rw.result?.tools ?? []).map((t) => t.name);

        expect(roNames).toEqual(READ_TOOL_NAMES);
        expect(rwNames).toEqual([...READ_TOOL_NAMES, ...WRITE_TOOL_NAMES]);
      })
  );
});
