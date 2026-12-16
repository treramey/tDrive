// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off -- Heterogeneous toolkit and MCP projection erases per-capability schemas at the boundary and restores them in the return type.
import type { Layer } from "effect";
import { Cause, Effect, Exit, Result, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";

import { CurrentSurface } from "./authorize.js";
import { failureSchemaOf } from "./contract.js";
import type {
  AnyCapability,
  FailureOf,
  InputOf,
  InputSchema,
  NameOf,
  OutputOf,
  PlainSchema,
  RequirementsOf as CapabilityRequirementsOf,
} from "./contract.js";
import { wireFailureSchema } from "./wire-failure.js";

const toolFor = <
  Name extends string,
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
>(
  name: Name,
  description: string,
  input: Input,
  output: Output,
  failure: Failure,
  needsApproval: boolean
) =>
  Tool.make(name, {
    description,
    failure: wireFailureSchema(failure),
    needsApproval,
    parameters: input,
    success: output,
  });

export type ToolOf<C> = ReturnType<
  typeof toolFor<NameOf<C>, InputOf<C>, OutputOf<C>, FailureOf<C>>
>;

export type ToolsOf<Caps extends readonly AnyCapability[]> = {
  readonly [C in Caps[number] as NameOf<C>]: ToolOf<C>;
};

export type RequirementsOf<Caps extends readonly AnyCapability[]> =
  CapabilityRequirementsOf<Caps[number]>;

export interface ToolkitProjection<Caps extends readonly AnyCapability[]> {
  readonly toolkit: Toolkit.Toolkit<ToolsOf<Caps>>;
  readonly layer: Layer.Layer<
    Tool.HandlersFor<ToolsOf<Caps>>,
    never,
    RequirementsOf<Caps>
  >;
}

const toTool = ({ contract }: AnyCapability) =>
  toolFor(
    contract.name,
    contract.description,
    contract.input,
    contract.output,
    failureSchemaOf(contract),
    contract.needsApproval
  )
    .annotate(Tool.Readonly, contract.annotations.readOnly)
    .annotate(Tool.Destructive, contract.annotations.destructive)
    .annotate(Tool.Idempotent, contract.annotations.idempotent)
    .annotate(Tool.OpenWorld, contract.annotations.openWorld);

export const toToolkit = <const Caps extends readonly AnyCapability[]>(
  capabilities: Caps
): ToolkitProjection<Caps> => {
  const made: unknown = Toolkit.make(...capabilities.map(toTool));
  // SAFETY: Toolkit.make is variadic over tool tuples; ToolsOf<Caps> restores the exact tool record type.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Projection boundary recovers tuple-derived tool map.
  const toolkit = made as Toolkit.Toolkit<ToolsOf<Caps>>;

  const layer = toolkit.toLayer(
    Effect.gen(function* buildToolkitHandlers() {
      const context = yield* Effect.context<RequirementsOf<Caps>>();

      const handlers: Record<
        string,
        (
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Toolkit decodes arguments before invoking handlers.
          input: unknown
        ) => Effect.Effect<unknown, unknown>
      > = {};

      for (const capability of capabilities) {
        // SAFETY: Toolkit decodes tool parameters with contract.input before invoking this handler.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Projection boundary erases handler input type.
        const run = capability.handler as (
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Toolkit decodes arguments before invoking handlers.
          input: unknown
        ) => Effect.Effect<unknown, unknown, RequirementsOf<Caps>>;

        handlers[capability.contract.name] = (input) =>
          run(input).pipe(
            Effect.provideService(CurrentSurface, "mcp"),
            Effect.provideContext(context)
          );
      }

      // SAFETY: every key matches the exact tool name from capabilities.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- Heterogeneous loop recovers mapped handler record.
      return handlers as unknown as Toolkit.HandlersFrom<ToolsOf<Caps>>;
    })
  );

  return { layer, toolkit };
};

const McpJsonRpcRequest = Schema.Struct({
  id: Schema.optional(
    Schema.Union([Schema.String, Schema.Finite, Schema.Null])
  ),
  jsonrpc: Schema.Literal("2.0"),
  method: Schema.String,
  params: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

export interface McpServerMeta {
  readonly name: string;
  readonly version: string;
}

const MCP_PROTOCOL_VERSIONS = [
  "2026-07-28",
  "2025-11-25",
  "2025-03-26",
  "2024-11-05",
] as const;

const jsonSchemaForContract = (contract: AnyCapability["contract"]) =>
  Schema.toJsonSchemaDocument(contract.input).schema;

export interface McpToolAnnotations {
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
  readOnlyHint: boolean;
  title?: string;
}

export const toMcpHandler = <const Caps extends readonly AnyCapability[]>(
  meta: McpServerMeta,
  capabilities: Caps
) => {
  const byName = new Map<string, AnyCapability>(
    capabilities.map((capability) => [capability.contract.name, capability])
  );

  const handleRpcBody = Effect.fn("McpProjection.handleRpcBody")(
    function* handleRpcBody(rawBody: string, protocolHeader?: string) {
      const decoded = yield* Schema.decodeEffect(
        Schema.fromJsonString(McpJsonRpcRequest)
      )(rawBody).pipe(
        Effect.mapError(() => ({
          error: { code: -32_700, message: "Invalid JSON-RPC 2.0 request" },
          id: null,
          jsonrpc: "2.0" as const,
        }))
      );

      const id = decoded.id ?? null;

      if (decoded.method === "initialize") {
        const requestedVersion =
          // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Optional JSON-RPC params field checked before protocol negotiation.
          typeof decoded.params?.protocolVersion === "string"
            ? decoded.params.protocolVersion
            : protocolHeader;

        const negotiated =
          requestedVersion !== undefined &&
          MCP_PROTOCOL_VERSIONS.some((version) => version === requestedVersion)
            ? requestedVersion
            : MCP_PROTOCOL_VERSIONS[0];

        return {
          id,
          jsonrpc: "2.0" as const,
          result: {
            capabilities: { tools: { listChanged: false } },
            protocolVersion: negotiated,
            serverInfo: meta,
          },
        };
      }

      if (
        decoded.method === "notifications/initialized" ||
        decoded.method === "ping"
      ) {
        return {
          id,
          jsonrpc: "2.0" as const,
          result: {},
        };
      }

      if (decoded.method === "tools/list") {
        const tools = capabilities
          .filter(
            ({ contract }) =>
              contract.authorization?.surfaces === undefined ||
              contract.authorization.surfaces.includes("mcp")
          )
          .map(({ contract }) => {
            const annotations: McpToolAnnotations = {
              destructiveHint: contract.annotations.destructive,
              idempotentHint: contract.annotations.idempotent,
              openWorldHint: contract.annotations.openWorld,
              readOnlyHint: contract.annotations.readOnly,
            };

            if (contract.annotations.title !== undefined) {
              annotations.title = contract.annotations.title;
            }

            return {
              annotations,
              description: contract.description,
              inputSchema: jsonSchemaForContract(contract),
              name: contract.name,
            };
          });

        return {
          id,
          jsonrpc: "2.0" as const,
          result: { tools },
        };
      }

      if (decoded.method === "tools/call") {
        const toolName =
          // oxlint-disable-next-line anti-slop/no-runtime-typeof -- JSON-RPC params.name is validated before tool dispatch.
          typeof decoded.params?.name === "string" ? decoded.params.name : "";

        const capability = byName.get(toolName);

        if (capability === undefined) {
          return {
            error: {
              code: -32_602,
              message: `Unknown tool: ${toolName}`,
            },
            id,
            jsonrpc: "2.0" as const,
          };
        }

        const rawArgs = decoded.params?.arguments ?? {};

        const parsedInput = yield* Schema.decodeUnknownEffect(
          capability.contract.input
        )(rawArgs).pipe(Effect.result);

        if (Result.isFailure(parsedInput)) {
          return {
            id,
            jsonrpc: "2.0" as const,
            result: {
              content: [
                {
                  text: JSON.stringify({
                    error: "Invalid tool arguments",
                    details: String(parsedInput.failure),
                  }),
                  type: "text" as const,
                },
              ],
              isError: true,
            },
          };
        }

        // SAFETY: parsedInput.right was decoded against capability.contract.input above.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Heterogeneous dispatch restores input type after Schema.decodeUnknownEffect.
        const run = capability.handler as (
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Heterogeneous dispatch passes validated input.
          input: unknown
        ) => Effect.Effect<unknown, unknown, RequirementsOf<Caps>>;

        const exit = yield* Effect.exit(
          run(parsedInput.success).pipe(
            Effect.provideService(CurrentSurface, "mcp")
          )
        );

        if (Exit.isSuccess(exit)) {
          const encoded = yield* Schema.encodeUnknownEffect(
            capability.contract.output
          )(exit.value).pipe(Effect.orElseSucceed(() => exit.value));

          return {
            id,
            jsonrpc: "2.0" as const,
            result: {
              content: [
                {
                  text: JSON.stringify(encoded),
                  type: "text" as const,
                },
              ],
              isError: false,
              structuredContent: encoded,
            },
          };
        }

        const failure = Cause.squash(exit.cause);

        const wireFailure = yield* Schema.encodeUnknownEffect(
          wireFailureSchema(failureSchemaOf(capability.contract))
        )(failure).pipe(
          Effect.orElseSucceed(() => ({
            message:
              failure instanceof Error ? failure.message : String(failure),
          }))
        );

        return {
          id,
          jsonrpc: "2.0" as const,
          result: {
            content: [
              {
                text: JSON.stringify(wireFailure),
                type: "text" as const,
              },
            ],
            isError: true,
          },
        };
      }

      return {
        error: {
          code: -32_601,
          message: `Method not found: ${decoded.method}`,
        },
        id,
        jsonrpc: "2.0" as const,
      };
    }
  );

  return { handleRpcBody };
};
