import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { runDeviceAuthTransition } from "../src/machines/device-auth.js";
import { runIndexingTransition } from "../src/machines/indexing.js";
import { runSitePublishTransition } from "../src/machines/site-publish.js";
import { evaluateReplay } from "../src/replay-ledger.js";
import {
  FileMutationSchema,
  InvalidSitePath,
  normalizeSitePath,
  sitePathCandidates,
} from "../src/schemas.js";

describe("Replay ledger (L4) and XState lifecycles (L3/L5)", () => {
  it("applies once, replays receipt on duplicate key, and keeps dead letters terminal", () => {
    const first = evaluateReplay(undefined, "k1", 1, 5, "rcpt_1");
    expect(first.applyEffect).toBe(true);
    expect(first.status).toBe("applied");

    const retry = evaluateReplay(first.entry, "k1", 2, 5, "rcpt_2");
    expect(retry.applyEffect).toBe(false);
    expect(retry.status).toBe("replayed");
    expect(retry.entry.receiptId).toBe("rcpt_1");

    const dead = evaluateReplay(undefined, "k2", 6, 5, "rcpt_3");
    expect(dead.applyEffect).toBe(false);
    expect(dead.status).toBe("dead-letter");

    const afterDead = evaluateReplay(dead.entry, "k2", 1, 5, "rcpt_4");
    expect(afterDead.applyEffect).toBe(false);
    expect(afterDead.status).toBe("dead-letter");
  });

  it.effect(
    "indexing machine keeps unknown provider failures retryable until attempt budget",
    () =>
      Effect.gen(function* testIndexing() {
        const retried = yield* runIndexingTransition(
          { fileId: "f1", maxAttempts: 2, version: 1 },
          [
            { type: "LEASE_ACQUIRED" },
            { reason: "AI timeout", type: "PROVIDER_UNKNOWN" },
          ]
        );

        expect(retried.state).toBe("retryableUnknown");
        expect(retried.context.attempts).toBe(1);

        const completed = yield* runIndexingTransition(
          { fileId: "f1", maxAttempts: 2, version: 1 },
          [
            { type: "LEASE_ACQUIRED" },
            { reason: "AI timeout", type: "PROVIDER_UNKNOWN" },
            { type: "LEASE_ACQUIRED" },
            { chunks: 4, type: "INDEXED" },
          ]
        );

        expect(completed.state).toBe("ready");
        expect(completed.context.chunks).toBe(4);
      })
  );

  it.effect(
    "site publish machine refuses commit until expected assets arrive",
    () =>
      Effect.gen(function* testSitePublish() {
        const premature = yield* runSitePublishTransition(
          { expectedAssets: 2, fileId: "s1", sessionId: "sess1" },
          [{ type: "ASSET_UPLOADED" }, { type: "COMMIT_REQUESTED" }]
        );

        expect(premature.state).toBe("uploading");

        const committed = yield* runSitePublishTransition(
          { expectedAssets: 2, fileId: "s1", sessionId: "sess1" },
          [
            { type: "ASSET_UPLOADED" },
            { type: "ASSET_UPLOADED" },
            { type: "COMMIT_REQUESTED" },
            { type: "COMMIT_CONFIRMED" },
          ]
        );

        expect(committed.state).toBe("committed");
      })
  );

  it.effect("device auth machine tracks approval and single claim", () =>
    Effect.gen(function* testDeviceAuth() {
      const claimed = yield* runDeviceAuthTransition(
        { deviceCode: "dc1", userCode: "ABCD-1234" },
        [{ credentialId: "key_1", type: "APPROVE" }, { type: "CLAIM" }]
      );

      expect(claimed.state).toBe("claimed");
      expect(claimed.context.credentialId).toBe("key_1");
    })
  );

  it("preserves site path safety and file mutation schema validation", () => {
    expect(normalizeSitePath("assets/app.js")).toBe("assets/app.js");
    expect(sitePathCandidates("")).toEqual(["index.html"]);
    expect(sitePathCandidates("docs")).toEqual(["docs", "docs/index.html"]);
    expect(() => normalizeSitePath("../secret")).toThrow(InvalidSitePath);

    const decoded = Schema.decodeSync(FileMutationSchema)({
      action: "rename",
      displayName: "report.pdf",
    });

    expect(decoded.action).toBe("rename");
  });
});
