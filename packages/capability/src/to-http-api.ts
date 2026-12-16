// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off -- Heterogeneous HTTP projection erases per-capability schemas at the loop boundary and restores them for callers.
import { Cause, Effect, Exit, Match, Predicate, Schema } from "effect";

import { ApprovalDenied } from "./approval.js";
import { AuthorizationDenied, CurrentSurface } from "./authorize.js";
import { failureSchemaOf } from "./contract.js";
import type { AnyCapability, AnyContract } from "./contract.js";
import type { RequirementsOf } from "./to-toolkit.js";
import { wireFailureSchema } from "./wire-failure.js";

export interface HttpDispatchResult {
  readonly body: unknown;
  readonly status: number;
}

const isAuthorizationDenied = Schema.is(AuthorizationDenied);
const isApprovalDenied = Schema.is(ApprovalDenied);

const statusForFailure = (
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Failure values from heterogeneous capability exits are inspected by tagged error class.
  failure: unknown
): number => {
  if (isAuthorizationDenied(failure)) {
    return Match.value(failure.verdict).pipe(
      Match.when("unauthenticated", () => 401),
      Match.when("unknown-fail-closed", () => 503),
      Match.when("forbidden", () => 403),
      Match.exhaustive
    );
  }

  if (isApprovalDenied(failure)) {
    return 403;
  }

  if (
    Predicate.isObject(failure) &&
    Predicate.hasProperty(failure, "status") &&
    Predicate.isNumber(failure.status)
  ) {
    return failure.status;
  }

  return 422;
};

export interface OpenApiOperation {
  readonly description: string;
  readonly operationId: string;
  readonly requestBody?:
    | {
        readonly content: {
          readonly "application/json": { readonly schema: object };
        };
        readonly required: true;
      }
    | undefined;
  readonly responses: {
    readonly "200": {
      readonly content: {
        readonly "application/json": { readonly schema: object };
      };
      readonly description: string;
    };
    readonly "401": { readonly description: string };
    readonly "403": { readonly description: string };
    readonly "422": { readonly description: string };
  };
  readonly summary: string;
}

export const toOpenApiDocument = (
  title: string,
  version: string,
  contracts: readonly AnyContract[]
) => {
  const paths: Record<string, Record<string, OpenApiOperation>> = {};

  for (const contract of contracts) {
    if (
      contract.authorization?.surfaces !== undefined &&
      !contract.authorization.surfaces.includes("http")
    ) {
      continue;
    }

    const method = (contract.http?.method ?? "POST").toLowerCase();
    const path = contract.http?.path ?? `/api/capabilities/${contract.name}`;
    const inputSchema = Schema.toJsonSchemaDocument(contract.input).schema;
    const outputSchema = Schema.toJsonSchemaDocument(contract.output).schema;
    const existing = paths[path] ?? {};

    existing[method] = {
      description: contract.description,
      operationId: contract.name,
      requestBody:
        method === "get" || method === "delete"
          ? undefined
          : {
              content: {
                "application/json": {
                  schema: inputSchema,
                },
              },
              required: true,
            },
      responses: {
        "200": {
          content: {
            "application/json": {
              schema: outputSchema,
            },
          },
          description: "Success",
        },
        "401": { description: "Authentication required" },
        "403": { description: "Forbidden or approval denied" },
        "422": { description: "Domain or validation failure" },
      },
      summary: contract.annotations.title ?? contract.name,
    };

    paths[path] = existing;
  }

  return {
    info: { title, version },
    openapi: "3.1.0",
    paths,
  };
};

export const toHttpApi = <const Caps extends readonly AnyCapability[]>(
  title: string,
  version: string,
  capabilities: Caps
) => {
  const byName = new Map<string, AnyCapability>(
    capabilities.map((capability) => [capability.contract.name, capability])
  );

  const openApi = toOpenApiDocument(
    title,
    version,
    capabilities.map((capability) => capability.contract)
  );

  const dispatch = Effect.fn("HttpApiProjection.dispatch")(function* dispatch(
    name: string,
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Untrusted JSON payload is validated through the contract's Effect Schema.
    rawInput: unknown
  ): Effect.fn.Return<HttpDispatchResult, never, RequirementsOf<Caps>> {
    const capability = byName.get(name);

    if (capability === undefined) {
      return {
        body: { error: "NotFound", message: `Unknown capability: ${name}` },
        status: 404,
      };
    }

    const decodedExit = yield* Effect.exit(
      Schema.decodeUnknownEffect(capability.contract.input)(rawInput)
    );

    if (Exit.isFailure(decodedExit)) {
      return {
        body: {
          error: "ValidationError",
          message: String(Cause.squash(decodedExit.cause)),
        },
        status: 400,
      };
    }

    // SAFETY: decodedExit.value passed Schema.decodeUnknownEffect(capability.contract.input).
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Heterogeneous dispatch restores input after runtime schema decoding.
    const run = capability.handler as (
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Heterogeneous dispatch passes schema-validated input.
      input: unknown
    ) => Effect.Effect<unknown, unknown, RequirementsOf<Caps>>;

    const exit = yield* Effect.exit(
      run(decodedExit.value).pipe(Effect.provideService(CurrentSurface, "http"))
    );

    if (Exit.isSuccess(exit)) {
      const encoded = yield* Schema.encodeUnknownEffect(
        capability.contract.output
      )(exit.value).pipe(Effect.orElseSucceed(() => exit.value));

      return {
        body: encoded,
        status: 200,
      };
    }

    const failure = Cause.squash(exit.cause);

    const wire = yield* Schema.encodeUnknownEffect(
      wireFailureSchema(failureSchemaOf(capability.contract))
    )(failure).pipe(
      Effect.orElseSucceed(() => ({
        message: failure instanceof Error ? failure.message : String(failure),
      }))
    );

    return {
      body: wire,
      status: statusForFailure(failure),
    };
  });

  return { dispatch, openApi };
};
