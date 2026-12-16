import { Effect, Layer } from "effect";

import { CartridgeDisabledError } from "./errors.js";
import { FeedbackPort } from "./ports.js";

export const feedbackOffLayer = Layer.succeed(
  FeedbackPort,
  FeedbackPort.of({
    enabled: false,
    recordFeedback: Effect.fn("FeedbackOff.recordFeedback")(() =>
      Effect.fail(
        new CartridgeDisabledError({
          cartridge: "feedback",
          reason: "Agent feedback cartridge is removed",
          status: 501,
        })
      )
    ),
  })
);
