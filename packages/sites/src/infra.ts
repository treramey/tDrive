import * as Effect from "effect/Effect";

export const declareSitesResources = () =>
  Effect.succeed({ routePrefix: "/s/" as const });
