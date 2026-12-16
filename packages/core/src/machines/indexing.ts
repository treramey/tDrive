import { watchActor } from "@tdrive/capability";
import { createEffectActor, sendAndAwait, setupEffect } from "@xstate/effect";
import { Effect, Schema } from "effect";

const IndexingContextSchema = Schema.Struct({
  attempts: Schema.Int,
  chunks: Schema.Int,
  fileId: Schema.String,
  lastError: Schema.NullOr(Schema.String),
  maxAttempts: Schema.Int,
  version: Schema.Int,
});

const IndexingInputSchema = Schema.Struct({
  fileId: Schema.String,
  maxAttempts: Schema.optionalKey(Schema.Int),
  version: Schema.Int,
});

const IndexingEventsSchemas = {
  DISABLE: Schema.Struct({}),
  INDEXED: Schema.Struct({ chunks: Schema.Int }),
  LEASE_ACQUIRED: Schema.Struct({}),
  PERMANENT_FAILURE: Schema.Struct({ reason: Schema.String }),
  PROVIDER_UNKNOWN: Schema.Struct({ reason: Schema.String }),
};

export type IndexingEvent =
  | { readonly type: "LEASE_ACQUIRED" }
  | { readonly chunks: number; readonly type: "INDEXED" }
  | { readonly reason: string; readonly type: "PROVIDER_UNKNOWN" }
  | { readonly reason: string; readonly type: "PERMANENT_FAILURE" }
  | { readonly type: "DISABLE" };

export const indexingMachine = setupEffect({
  schemas: {
    context: IndexingContextSchema,
    events: IndexingEventsSchemas,
    input: IndexingInputSchema,
  },
}).createMachine({
  context: ({ input }) => ({
    attempts: 0,
    chunks: 0,
    fileId: input.fileId,
    lastError: null,
    maxAttempts: input.maxAttempts ?? 3,
    version: input.version,
  }),
  id: "tdriveIndexing",
  initial: "pending",
  states: {
    disabled: { type: "final" },
    failed: { type: "final" },
    leased: {
      on: {
        DISABLE: { target: "disabled" },
        INDEXED: ({ context, event }) => ({
          context: { ...context, chunks: event.chunks, lastError: null },
          target: "ready" as const,
        }),
        PERMANENT_FAILURE: ({ context, event }) => ({
          context: { ...context, lastError: event.reason },
          target: "failed" as const,
        }),
        PROVIDER_UNKNOWN: ({ context, event }) => ({
          context: { ...context, lastError: event.reason },
          target:
            context.attempts < context.maxAttempts
              ? ("retryableUnknown" as const)
              : ("failed" as const),
        }),
      },
    },
    pending: {
      on: {
        DISABLE: { target: "disabled" },
        LEASE_ACQUIRED: ({ context }) => ({
          context: { ...context, attempts: context.attempts + 1 },
          target: "leased" as const,
        }),
      },
    },
    ready: { type: "final" },
    retryableUnknown: {
      on: {
        DISABLE: { target: "disabled" },
        LEASE_ACQUIRED: ({ context }) => ({
          context: { ...context, attempts: context.attempts + 1 },
          target: "leased" as const,
        }),
      },
    },
  },
});

export const runIndexingTransition = Effect.fn("IndexingMachine.run")(
  function* runIndexingTransition(
    input: typeof IndexingInputSchema.Type,
    events: readonly IndexingEvent[]
  ) {
    const actor = yield* createEffectActor(indexingMachine, { input });
    yield* watchActor("tdriveIndexing", actor);

    for (const event of events) {
      yield* sendAndAwait(actor, event);
    }

    const snapshot = actor.getSnapshot();

    return {
      context: snapshot.context,
      state: snapshot.value,
    };
  },
  Effect.scoped
);
