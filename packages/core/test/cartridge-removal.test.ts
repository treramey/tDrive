// @effect-diagnostics nodeBuiltinImport:off -- Two-part removal gate creates isolated temporary tsconfig projects and runs tsc.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "@effect/vitest";
import { CurrentSurface } from "@tdrive/capability";
import { Effect, Layer } from "effect";

import { makeTdriveAuthorizeLayer } from "../src/authority.js";
import { selectCapabilities } from "../src/capabilities.js";
import { feedbackOffLayer } from "../src/feedback-off.js";
import {
  FeedbackPort,
  SemanticPort,
  SitePublisherPort,
  ThumbnailPort,
} from "../src/ports.js";
import { semanticOffLayer } from "../src/semantic-off.js";
import { sitesOffLayer } from "../src/sites-off.js";
import { thumbnailsOffLayer } from "../src/thumbnails-off.js";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const tscBin = path.join(repoRoot, "node_modules/.bin/tsc");

const typecheckIsolated = (source: string, excludedPackage: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), "tdrive-removal-"));

  try {
    writeFileSync(
      path.join(dir, "tsconfig.json"),
      JSON.stringify(
        {
          compilerOptions: {
            module: "NodeNext",
            moduleResolution: "NodeNext",
            noEmit: true,
            paths: {
              "@tdrive/core": [
                path.join(repoRoot, "packages/core/src/index.ts"),
              ],
              "@tdrive/core/*": [path.join(repoRoot, "packages/core/src/*.ts")],
              [excludedPackage]: [
                path.join(dir, "__removed_cartridge_does_not_exist__"),
              ],
            },
            skipLibCheck: true,
            strict: true,
            target: "ES2023",
          },
          include: ["consumer.ts"],
        },
        null,
        2
      )
    );
    writeFileSync(path.join(dir, "consumer.ts"), source);

    const result = spawnSync(
      tscBin,
      ["--noEmit", "-p", path.join(dir, "tsconfig.json")],
      { cwd: repoRoot, encoding: "utf-8" }
    );

    return {
      output: `${result.stdout}${result.stderr}`,
      status: result.status,
    };
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
};

describe("Two-part cartridge removal gate (L6)", () => {
  const removableCartridges = [
    {
      fallbackExport: "semanticOffLayer",
      fallbackSubpath: "@tdrive/core/semantic-off",
      pkg: "@tdrive/semantic",
    },
    {
      fallbackExport: "thumbnailsOffLayer",
      fallbackSubpath: "@tdrive/core/thumbnails-off",
      pkg: "@tdrive/thumbnails",
    },
    {
      fallbackExport: "sitesOffLayer",
      fallbackSubpath: "@tdrive/core/sites-off",
      pkg: "@tdrive/sites",
    },
    {
      fallbackExport: "feedbackOffLayer",
      fallbackSubpath: "@tdrive/core/feedback-off",
      pkg: "@tdrive/feedback",
    },
  ] as const;

  it("preservation and absence typecheck checks pass for every removable cartridge", () => {
    for (const cartridge of removableCartridges) {
      const preservation = typecheckIsolated(
        `import { ${cartridge.fallbackExport} } from "${cartridge.fallbackSubpath}";\nexport const active = ${cartridge.fallbackExport};\n`,
        cartridge.pkg
      );

      expect(preservation.status).toBe(0);

      const absence = typecheckIsolated(
        `import * as removed from "${cartridge.pkg}";\nexport const broken = removed;\n`,
        cartridge.pkg
      );

      expect(absence.status).not.toBe(0);
      expect(absence.output).toContain("TS2307");
    }
  });

  it.effect(
    "retired capabilities disappear from discovery and fallbacks produce zero provider effects",
    () =>
      Effect.gen(function* verifyAbsence() {
        const withoutSitesAndFeedback = selectCapabilities({
          feedbackEnabled: false,
          sitesEnabled: false,
        });

        const names = withoutSitesAndFeedback.map((cap) => cap.contract.name);

        expect(names).toContain("listFiles");
        expect(names).toContain("searchFiles");
        expect(names).not.toContain("publishSite");
        expect(names).not.toContain("send_feedback");

        const fallbackEnv = Layer.mergeAll(
          semanticOffLayer,
          thumbnailsOffLayer,
          sitesOffLayer,
          feedbackOffLayer,
          makeTdriveAuthorizeLayer(
            Effect.succeed({
              currentGrantRevision: 1,
              currentRevocationEpoch: 1,
              guardState: "known",
              principal: {
                credentialId: "sess_1",
                grantRevision: 1,
                kind: "session",
                revocationEpoch: 1,
                scope: "read-write",
              },
            })
          )
        );

        const semanticQuery = yield* Effect.gen(function* readSemantic() {
          const port = yield* SemanticPort;

          return yield* port.querySimilar("invoice", 5);
        }).pipe(Effect.provide(fallbackEnv));

        expect(semanticQuery.verdict).toBe("unknown");
        expect(semanticQuery.matches).toEqual([]);

        const thumbResult = yield* Effect.gen(function* readThumb() {
          const port = yield* ThumbnailPort;

          return yield* port.renderSiteThumbnail({
            fileId: "f1",
            url: "https://files.example/s/f1/",
            version: 1,
          });
        }).pipe(Effect.provide(fallbackEnv));

        expect(thumbResult.rendered).toBe(false);

        const siteExit = yield* Effect.exit(
          Effect.gen(function* tryPublish() {
            const port = yield* SitePublisherPort;

            return yield* port.publishSite({ assets: [], displayName: "x" });
          }).pipe(
            Effect.provideService(CurrentSurface, "http"),
            Effect.provide(fallbackEnv)
          )
        );

        const feedbackExit = yield* Effect.exit(
          Effect.gen(function* tryFeedback() {
            const port = yield* FeedbackPort;

            return yield* port.recordFeedback({
              actual: "a",
              expected: "b",
              kind: "bug",
              subject: "s",
            });
          }).pipe(Effect.provide(fallbackEnv))
        );

        expect(siteExit._tag).toBe("Failure");
        expect(feedbackExit._tag).toBe("Failure");
      })
  );
});
