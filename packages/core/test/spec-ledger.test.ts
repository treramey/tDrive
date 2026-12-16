// @effect-diagnostics nodeBuiltinImport:off -- Ledger verification reads SPEC.md from the workspace root.
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "@effect/vitest";

import { auditSpecLedger } from "../../../scripts/spec-telemetry.js";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

describe("SPEC.md conformance ledger and epistemic telemetry (L7)", () => {
  it("validates the live SPEC.md ledger with zero broken links and all 7 laws covered", () => {
    const markdown = readFileSync(path.join(repoRoot, "SPEC.md"), "utf-8");
    const { errors, report } = auditSpecLedger(markdown, repoRoot);

    expect(errors).toEqual([]);
    expect(report.laws).toHaveLength(7);
    expect(report.conformanceVectors).toEqual({ authority: 858, verdict: 112 });
    expect(report.distinctTargets).toBeGreaterThan(10);
  });

  it("rejects broken links, unknown evidence labels, and uncovered laws (L7)", () => {
    const broken = auditSpecLedger(
      "- **L1, `invented-tier` claim.** [missing](packages/core/src/does-not-exist.ts)\n",
      repoRoot
    );

    expect(broken.errors.some((e) => e.includes("Broken SPEC.md link"))).toBe(
      true
    );
    expect(
      broken.errors.some((e) => e.includes("Unknown evidence label"))
    ).toBe(true);
    expect(
      broken.errors.some((e) => e.includes("Missing conformance claims for L7"))
    ).toBe(true);
  });
});
