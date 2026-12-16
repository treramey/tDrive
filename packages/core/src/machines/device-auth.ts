import { watchActor } from "@tdrive/capability";
import { createEffectActor, sendAndAwait, setupEffect } from "@xstate/effect";
import { Effect, Schema } from "effect";

const DeviceAuthContextSchema = Schema.Struct({
  credentialId: Schema.NullOr(Schema.String),
  deviceCode: Schema.String,
  userCode: Schema.String,
});

const DeviceAuthInputSchema = Schema.Struct({
  deviceCode: Schema.String,
  userCode: Schema.String,
});

const DeviceAuthEventsSchemas = {
  APPROVE: Schema.Struct({ credentialId: Schema.String }),
  CLAIM: Schema.Struct({}),
  DENY: Schema.Struct({}),
  EXPIRE: Schema.Struct({}),
};

export type DeviceAuthEvent =
  | { readonly credentialId: string; readonly type: "APPROVE" }
  | { readonly type: "DENY" }
  | { readonly type: "EXPIRE" }
  | { readonly type: "CLAIM" };

export const deviceAuthMachine = setupEffect({
  schemas: {
    context: DeviceAuthContextSchema,
    events: DeviceAuthEventsSchemas,
    input: DeviceAuthInputSchema,
  },
}).createMachine({
  context: ({ input }) => ({
    credentialId: null,
    deviceCode: input.deviceCode,
    userCode: input.userCode,
  }),
  id: "tdriveDeviceAuth",
  initial: "pending",
  states: {
    approved: {
      on: {
        CLAIM: { target: "claimed" },
        EXPIRE: { target: "expired" },
      },
    },
    claimed: { type: "final" },
    denied: { type: "final" },
    expired: { type: "final" },
    pending: {
      on: {
        APPROVE: ({ context, event }) => ({
          context: { ...context, credentialId: event.credentialId },
          target: "approved" as const,
        }),
        DENY: { target: "denied" },
        EXPIRE: { target: "expired" },
      },
    },
  },
});

export const runDeviceAuthTransition = Effect.fn("DeviceAuthMachine.run")(
  function* runDeviceAuthTransition(
    input: typeof DeviceAuthInputSchema.Type,
    events: readonly DeviceAuthEvent[]
  ) {
    const actor = yield* createEffectActor(deviceAuthMachine, { input });
    yield* watchActor("tdriveDeviceAuth", actor);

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
