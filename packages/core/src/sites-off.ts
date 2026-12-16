import { Effect, Layer } from "effect";

import { CartridgeDisabledError } from "./errors.js";
import { SitePublisherPort } from "./ports.js";

export const sitesOffLayer = Layer.succeed(
  SitePublisherPort,
  SitePublisherPort.of({
    enabled: false,
    publishSite: Effect.fn("SitesOff.publishSite")(() =>
      Effect.fail(
        new CartridgeDisabledError({
          cartridge: "sites",
          reason: "Static site publishing cartridge is removed",
          status: 501,
        })
      )
    ),
  })
);
