import { watchActor } from "@tdrive/capability";
import { createEffectActor, sendAndAwait, setupEffect } from "@xstate/effect";
import { Effect, Schema } from "effect";

const SitePublishContextSchema = Schema.Struct({
  expectedAssets: Schema.Int,
  fileId: Schema.String,
  sessionId: Schema.String,
  uploadedAssets: Schema.Int,
});

const SitePublishInputSchema = Schema.Struct({
  expectedAssets: Schema.Int,
  fileId: Schema.String,
  sessionId: Schema.String,
});

const SitePublishEventsSchemas = {
  ABORT: Schema.Struct({}),
  ASSET_UPLOADED: Schema.Struct({}),
  COMMIT_CONFIRMED: Schema.Struct({}),
  COMMIT_REQUESTED: Schema.Struct({}),
  EXPIRE: Schema.Struct({}),
};

export type SitePublishEvent =
  | { readonly type: "ASSET_UPLOADED" }
  | { readonly type: "COMMIT_REQUESTED" }
  | { readonly type: "COMMIT_CONFIRMED" }
  | { readonly type: "EXPIRE" }
  | { readonly type: "ABORT" };

export const sitePublishMachine = setupEffect({
  schemas: {
    context: SitePublishContextSchema,
    events: SitePublishEventsSchemas,
    input: SitePublishInputSchema,
  },
}).createMachine({
  context: ({ input }) => ({
    expectedAssets: input.expectedAssets,
    fileId: input.fileId,
    sessionId: input.sessionId,
    uploadedAssets: 0,
  }),
  id: "tdriveSitePublish",
  initial: "draft",
  states: {
    aborted: { type: "final" },
    committed: { type: "final" },
    committing: {
      on: {
        ABORT: { target: "aborted" },
        COMMIT_CONFIRMED: { target: "committed" },
      },
    },
    draft: {
      on: {
        ABORT: { target: "aborted" },
        ASSET_UPLOADED: ({ context }) => ({
          context: { ...context, uploadedAssets: context.uploadedAssets + 1 },
          target: "uploading" as const,
        }),
        EXPIRE: { target: "expired" },
      },
    },
    expired: { type: "final" },
    uploading: {
      on: {
        ABORT: { target: "aborted" },
        ASSET_UPLOADED: ({ context }) => ({
          context: { ...context, uploadedAssets: context.uploadedAssets + 1 },
        }),
        COMMIT_REQUESTED: ({ context }) =>
          context.uploadedAssets >= context.expectedAssets
            ? { target: "committing" as const }
            : {},
        EXPIRE: { target: "expired" },
      },
    },
  },
});

export const runSitePublishTransition = Effect.fn("SitePublishMachine.run")(
  function* runSitePublishTransition(
    input: typeof SitePublishInputSchema.Type,
    events: readonly SitePublishEvent[]
  ) {
    const actor = yield* createEffectActor(sitePublishMachine, { input });
    yield* watchActor("tdriveSitePublish", actor);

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
