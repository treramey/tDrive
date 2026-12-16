// @effect-diagnostics nodeBuiltinImport:off -- Canary test creates disposable TypeScript files and invokes the real effect-tsrs binary.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "@effect/vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const coreRoot = path.resolve(import.meta.dirname, "..");
const effectTsrsBin = path.join(repoRoot, "node_modules/.bin/effect-tsrs");

const runCanary = (source: string) => {
  const dir = mkdtempSync(path.join(coreRoot, ".canary-"));

  try {
    writeFileSync(
      path.join(dir, "tsconfig.json"),
      JSON.stringify(
        {
          extends: path.join(repoRoot, "tsconfig.base.json"),
          include: ["plant.ts"],
        },
        null,
        2
      )
    );
    writeFileSync(path.join(dir, "plant.ts"), source);

    const result = spawnSync(
      effectTsrsBin,
      [
        "diagnostics",
        "--project",
        path.join(dir, "tsconfig.json"),
        "--strict",
        "--type-check",
      ],
      {
        cwd: repoRoot,
        encoding: "utf-8",
      }
    );

    return {
      output: `${result.stdout}${result.stderr}`,
      status: result.status,
    };
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
};

describe("Effect fence planted-bug canary (L7)", () => {
  it("accepts a clean traced Effect program", () => {
    const result = runCanary(
      [
        'import { Effect } from "effect";',
        'export const clean = Effect.fn("Canary.clean")(function* clean() {',
        "  return yield* Effect.succeed(42);",
        "});",
      ].join("\n")
    );

    expect(result.status).toBe(0);
  });

  it("catches floating Effect, try/catch in Effect.gen, nested Effect.runSync, and missing span", () => {
    const plants = [
      {
        diagnostic: "floatingEffect",
        source: [
          'import { Effect } from "effect";',
          'export const bad = Effect.fn("Canary.floating")(function* bad() {',
          '  Effect.log("dropped");',
          "  return yield* Effect.succeed(1);",
          "});",
        ].join("\n"),
      },
      {
        diagnostic: "tryCatchInEffectGen",
        source: [
          'import { Effect } from "effect";',
          'export const bad = Effect.fn("Canary.tryCatch")(function* bad() {',
          "  try {",
          "    return yield* Effect.succeed(1);",
          "  } catch {",
          "    return 0;",
          "  }",
          "});",
        ].join("\n"),
      },
      {
        diagnostic: "runEffectInsideEffect",
        source: [
          'import { Effect } from "effect";',
          'export const bad = Effect.fn("Canary.nestedRun")(function* bad() {',
          "  return Effect.runSync(Effect.succeed(1));",
          "});",
        ].join("\n"),
      },
      {
        diagnostic: "effectFnOpportunity",
        source: [
          'import { Effect } from "effect";',
          "export const bad = (n: number) =>",
          "  Effect.gen(function* missingSpan() {",
          "    return yield* Effect.succeed(n + 1);",
          "  });",
        ].join("\n"),
      },
    ] as const;

    for (const plant of plants) {
      const result = runCanary(plant.source);

      expect(result.status).toBe(1);
      expect(result.output).toContain(plant.diagnostic);
    }
  });
});
