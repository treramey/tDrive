import { Schema } from "effect";

export const ReplayStatusSchema = Schema.Literals([
  "applied",
  "replayed",
  "dead-letter",
]);

export type ReplayStatus = typeof ReplayStatusSchema.Type;

export const ReplayEntrySchema = Schema.Struct({
  attempts: Schema.Int,
  key: Schema.String,
  receiptId: Schema.NullOr(Schema.String),
  status: Schema.Literals(["applied", "dead-letter"]),
});

export type ReplayEntry = typeof ReplayEntrySchema.Type;

export interface ReplayDecision {
  readonly applyEffect: boolean;
  readonly entry: ReplayEntry;
  readonly status: ReplayStatus;
}

export const evaluateReplay = (
  existing: ReplayEntry | undefined,
  key: string,
  attempt: number,
  maxAttempts: number,
  newReceiptId: string
): ReplayDecision => {
  if (existing !== undefined) {
    if (existing.status === "dead-letter") {
      return {
        applyEffect: false,
        entry: existing,
        status: "dead-letter",
      };
    }

    return {
      applyEffect: false,
      entry: {
        ...existing,
        attempts: Math.max(existing.attempts, attempt),
      },
      status: "replayed",
    };
  }

  if (attempt > maxAttempts) {
    return {
      applyEffect: false,
      entry: {
        attempts: attempt,
        key,
        receiptId: null,
        status: "dead-letter",
      },
      status: "dead-letter",
    };
  }

  return {
    applyEffect: true,
    entry: {
      attempts: attempt,
      key,
      receiptId: newReceiptId,
      status: "applied",
    },
    status: "applied",
  };
};
