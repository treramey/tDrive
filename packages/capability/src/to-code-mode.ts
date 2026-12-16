// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off asyncFunction:off -- Heterogeneous code-mode projection runs user async JS with a Promise-based tools bridge.
import { Cause, Effect, Exit, Schema } from "effect";

import { CurrentSurface } from "./authorize.js";
import { failureSchemaOf } from "./contract.js";
import type { AnyCapability } from "./contract.js";
import type { RequirementsOf } from "./to-toolkit.js";
import { wireFailureSchema } from "./wire-failure.js";

export const ExecuteInput = Schema.Struct({
  code: Schema.String,
});

export const ExecuteResult = Schema.Struct({
  logs: Schema.Array(Schema.String),
  result: Schema.Json,
  toolCalls: Schema.Array(Schema.String),
  truncated: Schema.Boolean,
});

export class ExecuteError extends Schema.TaggedError<
  ExecuteError,
  { readonly brand: unique symbol }
>()(
  "ExecuteError",
  {
    detail: Schema.String,
    kind: Schema.Literals(["syntax", "runtime", "forbidden", "tool"]),
    logs: Schema.Array(Schema.String),
    toolCalls: Schema.Array(Schema.String),
    truncated: Schema.Boolean,
  },
  { description: "ExecuteError", httpApiStatus: 422 }
) {
  override get message(): string {
    return this.detail;
  }
}

const FORBIDDEN_PATTERN =
  /\b(?:import|require|process|globalThis|fetch|eval|Function|constructor)\b/u;

const MAX_LOGS = 50;
const MAX_CALLS = 20;

export const toCodeMode = <const Caps extends readonly AnyCapability[]>(
  capabilities: Caps
) => {
  const allowedCapabilities = capabilities.filter(
    ({ contract }) =>
      contract.annotations.readOnly &&
      (contract.authorization?.surfaces === undefined ||
        contract.authorization.surfaces.includes("code-mode"))
  );

  const byName = new Map<string, AnyCapability>(
    allowedCapabilities.map((capability) => [
      capability.contract.name,
      capability,
    ])
  );

  const catalog = allowedCapabilities.map(({ contract }) => ({
    description: contract.description,
    inputSchema: Schema.toJsonSchemaDocument(contract.input).schema,
    name: contract.name,
  }));

  const execute = Effect.fn("CodeMode.execute")(function* execute(
    input: typeof ExecuteInput.Type
  ): Effect.fn.Return<
    typeof ExecuteResult.Type,
    ExecuteError,
    RequirementsOf<Caps>
  > {
    const logs: string[] = [];
    const toolCalls: string[] = [];
    let truncated = false;

    if (FORBIDDEN_PATTERN.test(input.code)) {
      return yield* new ExecuteError({
        detail:
          "Code mode forbids imports, fetch, eval, process, and global access",
        kind: "forbidden",
        logs,
        toolCalls,
        truncated,
      });
    }

    const context = yield* Effect.context<RequirementsOf<Caps>>();
    const runExitWith = Effect.runPromiseExitWith(context);
    const runWith = Effect.runPromiseWith(context);

    const pushLog = (line: string) => {
      if (logs.length >= MAX_LOGS) {
        truncated = true;

        return;
      }

      logs.push(line);
    };

    const invokeTool = async (
      name: string,
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Code mode user script passes untrusted JSON arguments.
      rawArgs: unknown
      // oxlint-disable-next-line anti-slop/no-unknown-returns -- User code-mode scripts receive dynamically typed JSON outputs from heterogeneous tools.
    ): Promise<unknown> => {
      if (toolCalls.length >= MAX_CALLS) {
        truncated = true;
        throw new Error(`Exceeded maximum tool call budget (${MAX_CALLS})`);
      }

      const capability = byName.get(name);

      if (capability === undefined) {
        throw new Error(`Tool not reachable in code-mode: ${name}`);
      }

      toolCalls.push(name);

      const exit = await runExitWith(
        Effect.gen(function* callFromCodeMode() {
          const decoded = yield* Schema.decodeUnknownEffect(
            capability.contract.input
          )(rawArgs ?? {});

          // SAFETY: decoded passed Schema.decodeUnknownEffect(capability.contract.input).
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Heterogeneous code-mode bridge restores handler input after decoding.
          const run = capability.handler as (
            // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Heterogeneous bridge passes decoded input.
            args: unknown
          ) => Effect.Effect<unknown, unknown, RequirementsOf<Caps>>;

          return yield* run(decoded).pipe(
            Effect.provideService(CurrentSurface, "code-mode")
          );
        })
      );

      if (Exit.isSuccess(exit)) {
        return exit.value;
      }

      const failure = Cause.squash(exit.cause);

      const wire = await runWith(
        Schema.encodeUnknownEffect(
          wireFailureSchema(failureSchemaOf(capability.contract))
        )(failure).pipe(
          Effect.orElseSucceed(() => ({
            message:
              failure instanceof Error ? failure.message : String(failure),
          }))
        )
      );

      throw new Error(JSON.stringify(wire));
    };

    type SandboxToolEntry =
      | {
          readonly search: (args: { readonly query: string }) => Promise<{
            readonly matches: typeof catalog;
            readonly total: number;
          }>;
        }
      // oxlint-disable-next-line anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- Heterogeneous code-mode tool bridge accepts and returns JSON values.
      | ((args: unknown) => Promise<unknown>);

    const toolEntries: readonly (readonly [string, SandboxToolEntry])[] = [
      [
        "$codemode",
        Object.freeze({
          search: ({ query }: { readonly query: string }) => {
            const needle = query.trim().toLowerCase();

            const matches = catalog.filter(
              (entry) =>
                needle === "" ||
                entry.name.toLowerCase().includes(needle) ||
                entry.description.toLowerCase().includes(needle)
            );

            return Promise.resolve({ matches, total: catalog.length });
          },
        }),
      ],
      ...allowedCapabilities.map((capability) => {
        const capabilityName = capability.contract.name;

        return [
          capabilityName,
          (
            // oxlint-disable-next-line anti-slop/no-unknown-parameters -- User code passes untrusted JSON arguments.
            args: unknown
          ) => invokeTool(capabilityName, args),
        ] as const;
      }),
    ];

    const toolsProxy = Object.fromEntries(toolEntries);

    const sandboxConsole = Object.freeze({
      log: (...items: readonly unknown[]) => {
        pushLog(
          items
            .map((item) =>
              // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Console log formatter handles arbitrary user-logged values.
              typeof item === "string" ? item : JSON.stringify(item)
            )
            .join(" ")
        );
      },
    });

    type CompiledSandboxFn = (
      tools: Readonly<Record<string, SandboxToolEntry>>,
      console: typeof sandboxConsole
      // oxlint-disable-next-line anti-slop/no-unknown-returns -- User code-mode function returns arbitrary value validated by Schema.Json.
    ) => Promise<unknown>;

    // oxlint-disable-next-line typescript/no-unsafe-assignment -- Object.getPrototypeOf returns any in lib.es5.d.ts.
    const asyncProto: { readonly constructor: unknown } = Object.getPrototypeOf(
      async () => {
        await Promise.resolve();
      }
    );

    // SAFETY: AsyncFunction constructor is obtained from an async function prototype and produces an async function with (tools, console) parameters.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ECMAScript does not expose AsyncFunction on globalThis.
    const AsyncFunction = asyncProto.constructor as new (
      ...args: readonly string[]
    ) => CompiledSandboxFn;

    const compiled = yield* Effect.try({
      catch: (cause) =>
        new ExecuteError({
          detail: cause instanceof Error ? cause.message : String(cause),
          kind: "syntax",
          logs,
          toolCalls,
          truncated,
        }),
      try: () =>
        new AsyncFunction("tools", "console", `"use strict";\n${input.code}`),
    });

    const rawResult = yield* Effect.tryPromise({
      catch: (cause) =>
        new ExecuteError({
          detail: cause instanceof Error ? cause.message : String(cause),
          kind: "runtime",
          logs,
          toolCalls,
          truncated,
        }),
      try: () => compiled(Object.freeze(toolsProxy), sandboxConsole),
    });

    const jsonResult = yield* Schema.decodeUnknownEffect(Schema.Json)(
      rawResult === undefined ? null : rawResult
    ).pipe(
      Effect.mapError(
        () =>
          new ExecuteError({
            detail: "Code mode return value must be JSON-serializable",
            kind: "runtime",
            logs,
            toolCalls,
            truncated,
          })
      )
    );

    return {
      logs,
      result: jsonResult,
      toolCalls,
      truncated,
    };
  });

  return { catalog, execute };
};
