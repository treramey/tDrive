// @effect-diagnostics nodeBuiltinImport:off -- Fence fixture test invokes real oxlint on disposable workspace fixtures.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "@effect/vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const oxlintBin = path.join(repoRoot, "node_modules/.bin/oxlint");

const lintFixture = (relativePath: string, source: string) => {
  const target = path.join(repoRoot, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, source);

  try {
    const result = spawnSync(
      oxlintBin,
      ["--config", path.join(repoRoot, "oxlint.config.ts"), target],
      { cwd: repoRoot, encoding: "utf-8" }
    );

    return {
      output: `${result.stdout}${result.stderr}`,
      status: result.status,
    };
  } finally {
    rmSync(target, { force: true });
  }
};

describe("Oxlint boundary, pattern, and comment fence proofs (L2, L6, L7)", () => {
  it("rejects provider adapter imports in packages/core/src (no-core-adapters)", () => {
    const res = lintFixture(
      "packages/core/src/__fence_fixture_adapter__.ts",
      'import "@alchemy.run/cloudflare";\nexport const x = 1;\n'
    );

    expect(res.status).not.toBe(0);
    expect(res.output).toContain("no-core-adapters");
  });

  it("rejects importing a removable cartridge outside its seam (no-cross-layer-imports)", () => {
    const res = lintFixture(
      "apps/web/src/lib/server/__fence_fixture_seam__.ts",
      'import "@tdrive/semantic";\nexport const x = 1;\n'
    );

    expect(res.status).not.toBe(0);
    expect(res.output).toContain("no-cross-layer-imports");
  });

  it("rejects hand-rolled MCP server libraries (no-hand-rolled-surface)", () => {
    const res = lintFixture(
      "packages/core/src/__fence_fixture_mcp__.ts",
      'import "@modelcontextprotocol/server";\nexport const x = 1;\n'
    );

    expect(res.status).not.toBe(0);
    expect(res.output).toContain("no-hand-rolled-surface");
  });

  it("rejects prose comments and reasonless disable directives (no-comments)", () => {
    const prose = lintFixture(
      "packages/core/src/__fence_fixture_prose__.ts",
      "// explanatory prose comment\nexport const x = 1;\n"
    );

    expect(prose.status).not.toBe(0);
    expect(prose.output).toContain("no-comments");

    const reasonless = lintFixture(
      "packages/core/src/__fence_fixture_directive__.ts",
      "// oxlint-disable-next-line no-unused-vars\nexport const x = 1;\n"
    );

    expect(reasonless.status).not.toBe(0);
    expect(reasonless.output).toContain("directive-reason");
  });

  it("rejects bare retain() without a stage predicate (retain-needs-stage-policy)", () => {
    const res = lintFixture(
      "apps/infra/src/__fence_fixture_retain__.ts",
      "const retain = () => 1;\nexport const x = retain();\n"
    );

    expect(res.status).not.toBe(0);
    expect(res.output).toContain("retain-needs-stage-policy");
  });
});
