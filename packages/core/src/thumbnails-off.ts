import { Effect, Layer } from "effect";

import { ThumbnailPort } from "./ports.js";

export const thumbnailsOffLayer = Layer.succeed(
  ThumbnailPort,
  ThumbnailPort.of({
    enabled: false,
    renderSiteThumbnail: Effect.fn("ThumbnailsOff.renderSiteThumbnail")(() =>
      Effect.succeed({ rendered: false })
    ),
  })
);
