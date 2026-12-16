import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Ref, Schema } from "effect";

import { Approval, ApprovalDenied } from "../src/approval.js";
import {
  AuthorizationDenied,
  Authorize,
  CurrentSurface,
} from "../src/authorize.js";
import { defineContract } from "../src/contract.js";
import { implement } from "../src/implement.js";
import { toCodeMode } from "../src/to-code-mode.js";
import { toHttpApi } from "../src/to-http-api.js";
import { toMcpHandler } from "../src/to-toolkit.js";

class DemoError extends Schema.TaggedError<
  DemoError,
  { readonly brand: unique symbol }
>()("DemoError", {
  cause: Schema.optional(Schema.String),
  code: Schema.String,
  message: Schema.String,
}) {}

const readContract = defineContract("readNote", {
  annotations: { idempotent: true, readOnly: true },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: ["http", "mcp", "rpc", "cli", "code-mode"],
  },
  description: "Read a note by id",
  failure: DemoError,
  input: Schema.Struct({ id: Schema.String }),
  output: Schema.Struct({ body: Schema.String, id: Schema.String }),
});

const writeContract = defineContract("writeNote", {
  annotations: { destructive: true, readOnly: false },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: ["http", "mcp", "cli"],
  },
  description: "Write a note requiring approval",
  failure: DemoError,
  input: Schema.Struct({ body: Schema.String, id: Schema.String }),
  needsApproval: true,
  output: Schema.Struct({ id: Schema.String, ok: Schema.Boolean }),
});

describe("Capability L1/L2 enforcement and multi-surface projections", () => {
  it.effect(
    "blocks execution on initial refusal before prompting for approval (L1)",
    () =>
      Effect.gen(function* testRefusal() {
        const calls = yield* Ref.make({ approvals: 0, executions: 0 });

        const cap = implement(writeContract, ({ id }) =>
          Ref.update(calls, (s) => ({
            ...s,
            executions: s.executions + 1,
          })).pipe(Effect.as({ id, ok: true }))
        );

        const approvalLayer = Layer.succeed(
          Approval,
          Approval.of({
            approve: Effect.fn("Approval.approve")(() =>
              Ref.update(calls, (s) => ({ ...s, approvals: s.approvals + 1 }))
            ),
          })
        );

        const exit = yield* Effect.exit(
          cap
            .handler({ body: "hi", id: "n1" })
            .pipe(
              Effect.provideService(CurrentSurface, "http"),
              Effect.provide(Layer.merge(Authorize.denyAll, approvalLayer))
            )
        );

        expect(exit._tag).toBe("Failure");
        expect(yield* Ref.get(calls)).toEqual({ approvals: 0, executions: 0 });
      })
  );

  it.effect(
    "re-checks authorization after approval and blocks handler if revoked during wait (L1)",
    () =>
      Effect.gen(function* testRevocationDuringWait() {
        const revoked = yield* Ref.make(false);
        const executions = yield* Ref.make(0);

        const cap = implement(writeContract, ({ id }) =>
          Ref.update(executions, (n) => n + 1).pipe(Effect.as({ id, ok: true }))
        );

        const authLayer = Layer.succeed(
          Authorize,
          Authorize.of({
            authorize: Effect.fn("Authorize.authorize")(function* check({
              capabilityName,
            }) {
              if (yield* Ref.get(revoked)) {
                return yield* AuthorizationDenied.refusal(
                  capabilityName,
                  "forbidden"
                );
              }

              return yield* Effect.void;
            }),
          })
        );

        const approvalLayer = Layer.succeed(
          Approval,
          Approval.of({
            approve: Effect.fn("Approval.approve")(() =>
              Ref.set(revoked, true)
            ),
          })
        );

        const exit = yield* Effect.exit(
          cap
            .handler({ body: "hi", id: "n1" })
            .pipe(
              Effect.provideService(CurrentSurface, "http"),
              Effect.provide(Layer.merge(authLayer, approvalLayer))
            )
        );

        expect(exit._tag).toBe("Failure");
        expect(yield* Ref.get(executions)).toBe(0);
      })
  );

  it.effect(
    "refuses excluded surfaces and keeps HTTP, MCP, and Code Mode equivalent (L2)",
    () =>
      Effect.gen(function* testSurfaces() {
        const readCap = implement(readContract, ({ id }) =>
          id === "fail"
            ? Effect.fail(
                new DemoError({
                  cause: "secret-internal-sql-trace",
                  code: "NOT_FOUND",
                  message: "Note not found",
                })
              )
            : Effect.succeed({ body: `content:${id}`, id })
        );

        const writeCap = implement(writeContract, ({ id }) =>
          Effect.succeed({ id, ok: true })
        );

        const capabilities = [readCap, writeCap] as const;
        const http = toHttpApi("Demo", "0.1.0", capabilities);

        const mcp = toMcpHandler(
          { name: "demo", version: "0.1.0" },
          capabilities
        );

        const codeMode = toCodeMode(capabilities);
        const env = Layer.merge(Authorize.allowAll, Approval.allowAll);

        const httpOk = yield* http
          .dispatch("readNote", { id: "a" })
          .pipe(Effect.provide(env));

        const mcpOk = yield* mcp
          .handleRpcBody(
            JSON.stringify({
              id: 1,
              jsonrpc: "2.0",
              method: "tools/call",
              params: { arguments: { id: "a" }, name: "readNote" },
            })
          )
          .pipe(Effect.provide(env));

        const cmOk = yield* codeMode
          .execute({ code: 'return await tools.readNote({ id: "a" });' })
          .pipe(Effect.provide(env));

        expect(httpOk).toEqual({
          body: { body: "content:a", id: "a" },
          status: 200,
        });
        expect(mcpOk.result?.structuredContent).toEqual({
          body: "content:a",
          id: "a",
        });
        expect(cmOk.result).toEqual({ body: "content:a", id: "a" });

        const httpFail = yield* http
          .dispatch("readNote", { id: "fail" })
          .pipe(Effect.provide(env));

        expect(JSON.stringify(httpFail.body)).not.toContain(
          "secret-internal-sql-trace"
        );

        const excludedExit = yield* Effect.exit(
          writeCap
            .handler({ body: "x", id: "1" })
            .pipe(
              Effect.provideService(CurrentSurface, "rpc"),
              Effect.provide(env)
            )
        );

        expect(excludedExit._tag).toBe("Failure");

        const cmWriteExit = yield* Effect.exit(
          codeMode
            .execute({
              code: 'return await tools.writeNote({ id: "1", body: "x" });',
            })
            .pipe(Effect.provide(env))
        );

        expect(cmWriteExit._tag).toBe("Failure");

        const cmForbiddenExit = yield* Effect.exit(
          codeMode
            .execute({ code: "return await fetch('https://example.com');" })
            .pipe(Effect.provide(env))
        );

        expect(cmForbiddenExit._tag).toBe("Failure");

        expect(Object.keys(http.openApi.paths)).toContain(
          "/api/capabilities/readNote"
        );
        expect(ApprovalDenied).toBeDefined();
      })
  );
});
