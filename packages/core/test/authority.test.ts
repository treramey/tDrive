import { describe, expect, it } from "@effect/vitest";
import { CurrentSurface } from "@tdrive/capability";
import { Effect, Layer } from "effect";

import {
  evaluateTdriveAuthority,
  makeTdriveAuthorizeLayer,
} from "../src/authority.js";
import type { TdriveAuthoritySnapshot } from "../src/authority.js";
import { createApiKey, renameFile, whoami } from "../src/capabilities.js";
import {
  AuthAdminPort,
  DriveConfigPort,
  FileStorePort,
  PrincipalPort,
} from "../src/ports.js";

const ownerSnapshot: TdriveAuthoritySnapshot = {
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
};

const rwKeySnapshot: TdriveAuthoritySnapshot = {
  currentGrantRevision: 1,
  currentRevocationEpoch: 1,
  guardState: "known",
  principal: {
    credentialId: "key_1",
    grantRevision: 1,
    kind: "api-key",
    revocationEpoch: 1,
    scope: "read-write",
  },
};

const roKeySnapshot: TdriveAuthoritySnapshot = {
  currentGrantRevision: 1,
  currentRevocationEpoch: 1,
  guardState: "known",
  principal: {
    credentialId: "key_2",
    grantRevision: 1,
    kind: "api-key",
    revocationEpoch: 1,
    scope: "read-only",
  },
};

describe("tdrive Authority PDP (L1, L2, L3)", () => {
  it("separates invoke grants from policy-admin grants (L1)", () => {
    expect(
      evaluateTdriveAuthority(ownerSnapshot, {
        action: "policy-admin",
        policyClass: "policy-admin",
        surface: "http",
        surfaces: ["session", "http"],
      })
    ).toBe("allow");

    for (const surface of [
      "session",
      "http",
      "mcp",
      "rpc",
      "cli",
      "code-mode",
    ] as const) {
      expect(
        evaluateTdriveAuthority(rwKeySnapshot, {
          action: "policy-admin",
          policyClass: "policy-admin",
          surface,
        })
      ).toBe("deny:forbidden");
    }
  });

  it("enforces read-only vs read-write scopes and surface exclusions (L2)", () => {
    expect(
      evaluateTdriveAuthority(roKeySnapshot, {
        action: "read",
        policyClass: "invoke",
        surface: "mcp",
      })
    ).toBe("allow");

    expect(
      evaluateTdriveAuthority(roKeySnapshot, {
        action: "write-post",
        policyClass: "invoke",
        surface: "mcp",
      })
    ).toBe("deny:forbidden");

    expect(
      evaluateTdriveAuthority(ownerSnapshot, {
        action: "policy-admin",
        policyClass: "policy-admin",
        surface: "mcp",
        surfaces: ["session", "http"],
      })
    ).toBe("deny:forbidden");
  });

  it("fails closed with unknown-fail-closed when guard state is unknown or stale (L3)", () => {
    expect(
      evaluateTdriveAuthority(
        { ...ownerSnapshot, guardState: "unknown" },
        { action: "read", policyClass: "invoke", surface: "http" }
      )
    ).toBe("deny:unknown-fail-closed");

    expect(
      evaluateTdriveAuthority(
        { ...rwKeySnapshot, currentRevocationEpoch: 2 },
        { action: "read", policyClass: "invoke", surface: "http" }
      )
    ).toBe("deny:unknown-fail-closed");
  });

  it.effect(
    "blocks invoke-only API key from createApiKey capability with zero handler execution",
    () =>
      Effect.gen(function* testPolicyAdminBlock() {
        let calls = 0;

        const adminLayer = Layer.succeed(
          AuthAdminPort,
          AuthAdminPort.of({
            createApiKey: Effect.fn("TestAuthAdmin.createApiKey")(() => {
              calls += 1;

              return Effect.die("must not execute");
            }),
            revokeApiKey: Effect.fn("TestAuthAdmin.revokeApiKey")(
              () => Effect.void
            ),
            revokeSessions: Effect.fn("TestAuthAdmin.revokeSessions")(() =>
              Effect.succeed({ revoked: 0 })
            ),
          })
        );

        const exit = yield* Effect.exit(
          createApiKey
            .handler({ name: "escalated", scope: "read-write" })
            .pipe(
              Effect.provideService(CurrentSurface, "http"),
              Effect.provide(
                Layer.merge(
                  adminLayer,
                  makeTdriveAuthorizeLayer(Effect.succeed(rwKeySnapshot))
                )
              )
            )
        );

        expect(exit._tag).toBe("Failure");
        expect(calls).toBe(0);
      })
  );

  it.effect(
    "allows whoami on code-mode and blocks renameFile on code-mode",
    () =>
      Effect.gen(function* testCodeModeBoundary() {
        const configLayer = Layer.succeed(DriveConfigPort, {
          contentOrigin: "http://localhost:5174",
          dashboardOrigin: "http://localhost:5173",
          maxTotalBytes: 1024,
          maxUploadBytes: 512,
        });

        const principalLayer = Layer.succeed(PrincipalPort, {
          credentialId: "key_1",
          kind: "api-key",
          scope: "read-write",
        });

        const filesLayer = Layer.succeed(
          FileStorePort,
          FileStorePort.of({
            getFile: Effect.fn("TestFiles.getFile")(() => Effect.die("unused")),
            listFiles: Effect.fn("TestFiles.listFiles")(() =>
              Effect.succeed({ files: [], nextCursor: null })
            ),
            renameFile: Effect.fn("TestFiles.renameFile")(() =>
              Effect.die("must not run")
            ),
            usageSummary: Effect.fn("TestFiles.usageSummary")(() =>
              Effect.succeed({
                fileCount: 0,
                maxTotalBytes: 1024,
                tagCount: 0,
                totalBytes: 0,
                trashCount: 0,
              })
            ),
          })
        );

        const authLayer = makeTdriveAuthorizeLayer(
          Effect.succeed(rwKeySnapshot)
        );

        const env = Layer.mergeAll(
          configLayer,
          principalLayer,
          filesLayer,
          authLayer
        );

        const who = yield* whoami
          .handler({})
          .pipe(
            Effect.provideService(CurrentSurface, "code-mode"),
            Effect.provide(env)
          );

        expect(who.kind).toBe("api-key");

        const writeExit = yield* Effect.exit(
          renameFile
            .handler({ displayName: "x", id: "f1" })
            .pipe(
              Effect.provideService(CurrentSurface, "code-mode"),
              Effect.provide(env)
            )
        );

        expect(writeExit._tag).toBe("Failure");
      })
  );
});
