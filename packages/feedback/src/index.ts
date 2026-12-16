import { FeedbackPort } from "@tdrive/core";
import type { AgentFeedbackInput, AgentFeedbackReceipt } from "@tdrive/core";
import { DateTime, Effect, Layer } from "effect";

export { declareFeedbackResources } from "./infra.js";

export interface FeedbackRecord {
  readonly count: number;
  readonly digest: string;
  readonly input: AgentFeedbackInput;
  readonly recordedAt: string;
  readonly status: "open" | "reopened";
}

const stableDigest = (input: AgentFeedbackInput) => {
  const payload = JSON.stringify([
    input.kind,
    input.subject.trim().toLowerCase(),
    input.expected.trim(),
    input.actual.trim(),
  ]);

  let hash = 2_166_136_261;

  for (let i = 0; i < payload.length; i += 1) {
    const code = payload.codePointAt(i) ?? 0;
    hash = (hash * 31 + code) % 4_294_967_291;
  }

  return `fb_${Math.abs(hash).toString(16).padStart(8, "0")}`;
};

export const makeMemoryFeedbackLayer = () => {
  const records = new Map<string, FeedbackRecord>();

  const layer = Layer.succeed(
    FeedbackPort,
    FeedbackPort.of({
      enabled: true,
      recordFeedback: Effect.fn("Feedback.recordFeedback")(
        function* recordFeedback(
          input
        ): Effect.fn.Return<AgentFeedbackReceipt> {
          const digest = stableDigest(input);
          const now = DateTime.formatIso(yield* DateTime.now);
          const existing = records.get(digest);

          if (existing !== undefined) {
            const updated: FeedbackRecord = {
              ...existing,
              count: existing.count + 1,
              recordedAt: now,
              status: "reopened",
            };

            records.set(digest, updated);

            return {
              digest,
              merged: true,
              recordedAt: now,
              status: "reopened",
            };
          }

          records.set(digest, {
            count: 1,
            digest,
            input,
            recordedAt: now,
            status: "open",
          });

          return {
            digest,
            merged: false,
            recordedAt: now,
            status: "open",
          };
        }
      ),
    })
  );

  return { layer, list: () => [...records.values()] };
};
