import { Context, Effect, Layer, Schema } from "effect";

import type { DependencyUnavailableError } from "./errors.js";

export const OwedWorkKindSchema = Schema.Literals([
  "blob-compensation",
  "semantic-index",
  "expired-site-session",
  "expired-trash-purge",
  "thumbnail-generation",
]);

export type OwedWorkKind = typeof OwedWorkKindSchema.Type;

export const OwedWorkItemSchema = Schema.Struct({
  attempts: Schema.Int,
  discoveredAt: Schema.String,
  id: Schema.String,
  kind: OwedWorkKindSchema,
  reason: Schema.String,
});

export type OwedWorkItem = typeof OwedWorkItemSchema.Type;

export const OwedWorkSummarySchema = Schema.Struct({
  items: Schema.Array(OwedWorkItemSchema),
  total: Schema.Int,
});

export type OwedWorkSummary = typeof OwedWorkSummarySchema.Type;

export interface OwedWorkPortService {
  readonly listOwedWork: (
    nowIso: string,
    limit: number
  ) => Effect.Effect<OwedWorkSummary, DependencyUnavailableError>;
}

export class OwedWorkPort extends Context.Service<
  OwedWorkPort,
  OwedWorkPortService
>()("@tdrive/core/owed-work/OwedWorkPort") {
  static readonly empty = Layer.succeed(
    OwedWorkPort,
    OwedWorkPort.of({
      listOwedWork: Effect.fn("OwedWorkPort.listOwedWork")(() =>
        Effect.succeed({ items: [], total: 0 })
      ),
    })
  );
}
