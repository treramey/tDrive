// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off -- Heterogeneous RPC projection erases capability channels at the loop boundary and restores them on the public signature.
// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off missingLayerContext:off -- Heterogeneous RPC projection erases capability channels at the loop boundary and restores them on the public signature.
import type { Layer } from "effect";
import { Effect } from "effect";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import { CurrentSurface } from "./authorize.js";
import type { AnyCapability, ContractOf, RequirementsOf } from "./contract.js";
import { toRpcGroup } from "./to-rpc-group.js";
import type { RpcsOf } from "./to-rpc-group.js";

export type ContractsOf<Caps extends readonly AnyCapability[]> = {
  readonly [K in keyof Caps]: ContractOf<Caps[K]>;
};

export interface RpcProjection<Caps extends readonly AnyCapability[]> {
  readonly group: RpcGroup.RpcGroup<RpcsOf<ContractsOf<Caps>>[number]>;
  readonly layer: Layer.Layer<
    Rpc.ToHandler<RpcsOf<ContractsOf<Caps>>[number]>,
    never,
    RequirementsOf<Caps>
  >;
}

export const toRpc = <const Caps extends readonly AnyCapability[]>(
  capabilities: Caps
): RpcProjection<Caps> => {
  const contracts = capabilities.map((capability) => capability.contract);
  // SAFETY: mapping preserves capability order and each capability exposes its exact contract.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Projection boundary recovers tuple order.
  const contractTuple = contracts as ContractsOf<Caps>;
  const { group } = toRpcGroup(contractTuple);

  const built = group.toLayer(
    Effect.gen(function* buildHandlers() {
      const context = yield* Effect.context<RequirementsOf<Caps>>();

      const handlers: Record<
        string,
        (
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- RpcGroup decodes payloads before dispatch.
          payload: unknown
        ) => Effect.Effect<unknown, unknown>
      > = {};

      for (const capability of capabilities) {
        // SAFETY: RpcGroup validates payload against this contract's input schema before dispatch.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Projection boundary erases handler input type.
        const run = capability.handler as (
          // oxlint-disable-next-line anti-slop/no-unknown-parameters -- RpcGroup decodes payloads before dispatch.
          input: unknown
        ) => Effect.Effect<unknown, unknown, RequirementsOf<Caps>>;

        handlers[capability.contract.name] = (payload) =>
          run(payload).pipe(
            Effect.provideService(CurrentSurface, "rpc"),
            Effect.provideContext(context)
          );
      }

      // SAFETY: keys match each contract name and handlers execute against the matching schema-backed RPC definition.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- Heterogeneous loop recovers mapped handler record.
      return handlers as unknown as RpcGroup.HandlersFrom<
        RpcsOf<ContractsOf<Caps>>[number]
      >;
    })
  );

  // SAFETY: every handler in built reads only RequirementsOf<Caps> via the captured Effect context.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- RpcGroup.toLayer cannot narrow heterogeneous handler requirements.
  const layer = built as unknown as Layer.Layer<
    Rpc.ToHandler<RpcsOf<ContractsOf<Caps>>[number]>,
    never,
    RequirementsOf<Caps>
  >;

  return { group, layer };
};
