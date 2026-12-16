import * as Effect from "effect/Effect";

export const declareThumbnailBindings = () =>
  Effect.succeed({ browserBindingName: "BROWSER" as const });
