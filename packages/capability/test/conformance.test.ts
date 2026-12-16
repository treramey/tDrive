import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  AuthorityVectors,
  evaluateAuthority,
  verifyAuthorityPdp,
} from "../src/authority-matrix.js";
import {
  createReadingDecoder,
  evaluateAuthorityPure,
  evaluateGate,
  evaluateVerdictVector,
  toCountsOnly,
  verifyAuthorityVectors,
  verifyVerdictVectors,
} from "../src/conformance.js";
import type {
  ConformanceVector,
  VerdictInput,
  WireFacts,
} from "../src/conformance.js";
import authorityVectorsJson from "../vectors/authority-boundary.v1.json" with { type: "json" };
import verdictVectorsJson from "../vectors/verdict-lattice.v1.json" with { type: "json" };

const authorityVectors: readonly ConformanceVector<WireFacts>[] =
  Schema.decodeUnknownSync(AuthorityVectors)(authorityVectorsJson);

const VerdictVectorSchema = Schema.Array(
  Schema.Struct({
    expected: Schema.Union([Schema.String, Schema.Boolean]),
    id: Schema.String,
    input: Schema.Struct({
      op: Schema.String,
      raw: Schema.optionalKey(Schema.Unknown),
      values: Schema.optionalKey(Schema.Array(Schema.String)),
    }),
  })
);

const verdictVectors: readonly ConformanceVector<VerdictInput>[] =
  Schema.decodeUnknownSync(VerdictVectorSchema)(verdictVectorsJson);

describe("Rat Stack portable conformance vectors", () => {
  it("passes all 858 authority boundary vectors in pure conformance evaluator", () => {
    const result = verifyAuthorityVectors(
      authorityVectors,
      evaluateAuthorityPure
    );

    expect(result.total).toBe(858);
    expect(result.passed).toBe(858);
    expect(result.mismatches).toEqual([]);
  });

  it("passes all 858 authority boundary vectors in Effect Schema PDP", () => {
    const parsed =
      Schema.decodeUnknownSync(AuthorityVectors)(authorityVectorsJson);

    const result = verifyAuthorityPdp(parsed, evaluateAuthority);

    expect(result.total).toBe(858);
    expect(result.passed).toBe(858);
    expect(result.mismatches).toEqual([]);
  });

  it("catches a planted stale-grant bug (L7 guard proof)", () => {
    const staleBug = verifyAuthorityVectors(authorityVectors, (facts) =>
      evaluateAuthorityPure({
        ...facts,
        grantRevision: facts.currentGrantRevision,
      })
    );

    expect(staleBug.mismatches.length).toBeGreaterThan(0);
  });

  it("passes all 112 verdict lattice vectors", () => {
    const result = verifyVerdictVectors(verdictVectors, evaluateVerdictVector);

    expect(result.total).toBe(112);
    expect(result.passed).toBe(112);
    expect(result.mismatches).toEqual([]);
  });

  it("rejects forged, copied, and cross-decoder readings (L3)", () => {
    const decoderA = createReadingDecoder(
      (raw: number) => (Number.isInteger(raw) && raw >= 0 ? raw : undefined),
      (n) => (n === 0 ? "pass" : "fail")
    );

    const decoderB = createReadingDecoder(
      (raw: number) => (Number.isInteger(raw) && raw >= 0 ? raw : undefined),
      (n) => (n === 0 ? "pass" : "fail")
    );

    const valid = decoderA.read(0);

    expect(evaluateGate(decoderA, valid)).toBe("pass");
    expect(evaluateGate(decoderA, { ...valid })).toBe("unknown");
    expect(evaluateGate(decoderB, valid)).toBe("unknown");
    expect(evaluateGate(decoderA, { value: 0, verdict: "pass" })).toBe(
      "unknown"
    );
    expect(toCountsOnly([])).toBeUndefined();
    expect(
      toCountsOnly([
        { verdict: "pass" },
        { verdict: "unknown" },
        { verdict: "fail" },
      ])
    ).toEqual({ fail: 1, pass: 1, unknown: 1 });
  });
});
