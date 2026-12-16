import { implement, toCommand } from "@tdrive/capability";
import {
  DependencyUnavailableError,
  listOwedWorkContract,
  sendFeedbackContract,
} from "@tdrive/core";
import { Effect, Schema } from "effect";
import { HttpBody, HttpClient } from "effect/http";

import { loadConfig } from "../config.ts";
import { apiRequest, decodeBody, ensureOk } from "../http.ts";

const invokeRemote = Effect.fn("CliCapabilities.invokeRemote")(
  function* invokeRemote(name: string, payload: typeof Schema.Json.Type) {
    const config = yield* loadConfig;
    const client = yield* HttpClient.HttpClient;
    const body = yield* HttpBody.json(payload);

    const response = yield* client
      .execute(
        apiRequest(
          "POST",
          `${config.endpoint}/api/capabilities/${name}`,
          config.apiKey,
          {
            body,
          }
        )
      )
      .pipe(Effect.flatMap(ensureOk));

    return response;
  }
);

const remoteFeedbackCapability = implement(
  sendFeedbackContract,
  Effect.fn("CliCapabilities.sendFeedback")(function* sendFeedback(input) {
    const response = yield* invokeRemote("send_feedback", input).pipe(
      Effect.mapError(
        (cause) =>
          new DependencyUnavailableError({
            dependency: "tdrive-http",
            reason: cause instanceof Error ? cause.message : String(cause),
            status: 503,
          })
      )
    );

    return yield* decodeBody(sendFeedbackContract.output, response).pipe(
      Effect.mapError(
        (cause) =>
          new DependencyUnavailableError({
            dependency: "tdrive-http",
            reason: cause.message,
            status: 503,
          })
      )
    );
  })
);

const remoteOwedWorkCapability = implement(
  listOwedWorkContract,
  Effect.fn("CliCapabilities.listOwedWork")(function* listOwedWork(input) {
    const response = yield* invokeRemote("listOwedWork", input).pipe(
      Effect.mapError(
        (cause) =>
          new DependencyUnavailableError({
            dependency: "tdrive-http",
            reason: cause instanceof Error ? cause.message : String(cause),
            status: 503,
          })
      )
    );

    return yield* decodeBody(listOwedWorkContract.output, response).pipe(
      Effect.mapError(
        (cause) =>
          new DependencyUnavailableError({
            dependency: "tdrive-http",
            reason: cause.message,
            status: 503,
          })
      )
    );
  })
);

export const feedbackCommand = toCommand(remoteFeedbackCapability, {
  name: "feedback",
});

export const owedWorkCommand = toCommand(remoteOwedWorkCapability, {
  name: "owed-work",
});
