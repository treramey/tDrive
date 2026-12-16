import * as Effect from "effect/Effect";

export const declareFeedbackResources = () =>
  Effect.succeed({ storage: "d1-table" as const });
