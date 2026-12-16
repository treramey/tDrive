import {
  AuthorizationDenied,
  Authorize,
  evaluateAuthority,
} from "@tdrive/capability";
import type {
  AuthorityDecision,
  AuthorityFacts,
  SurfaceKind,
} from "@tdrive/capability";
import { Effect, Layer, Schema } from "effect";

import { ApiKeyScopeSchema } from "./schemas.js";

export const GuardStateSchema = Schema.Literals([
  "known",
  "unknown",
  "unreachable",
]);

export type GuardState = typeof GuardStateSchema.Type;

export const TdrivePrincipalSchema = Schema.Union([
  Schema.Struct({
    credentialId: Schema.String,
    grantRevision: Schema.Natural,
    kind: Schema.Literal("session"),
    revocationEpoch: Schema.Natural,
    scope: Schema.Literal("read-write"),
  }),
  Schema.Struct({
    credentialId: Schema.String,
    grantRevision: Schema.Natural,
    kind: Schema.Literal("api-key"),
    revocationEpoch: Schema.Natural,
    scope: ApiKeyScopeSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("unauthenticated"),
  }),
]);

export type TdrivePrincipal = typeof TdrivePrincipalSchema.Type;

export interface TdriveAuthoritySnapshot {
  readonly currentGrantRevision: number;
  readonly currentRevocationEpoch: number;
  readonly guardState: GuardState;
  readonly principal: TdrivePrincipal;
  readonly publicRead?: boolean | undefined;
}

const mapAction = (
  policyClass: "invoke" | "policy-admin",
  action: string
): AuthorityFacts["action"] => {
  if (policyClass === "policy-admin") {
    return "policy-admin";
  }

  if (action === "read") {
    return "read";
  }

  return "write-post";
};

export const toAuthorityFacts = (
  snapshot: TdriveAuthoritySnapshot,
  request: {
    readonly action: string;
    readonly policyClass: "invoke" | "policy-admin";
    readonly surface: typeof SurfaceKind.Type;
    readonly surfaces?: readonly (typeof SurfaceKind.Type)[] | undefined;
  }
): AuthorityFacts => {
  const mappedAction = mapAction(request.policyClass, request.action);

  const resource: AuthorityFacts["resource"] =
    request.policyClass === "policy-admin"
      ? "org-policy"
      : "personal-workspace";

  const withOptionalFields = (base: AuthorityFacts): AuthorityFacts => {
    let result: AuthorityFacts = base;

    if (snapshot.publicRead !== undefined) {
      result = { ...result, publicRead: snapshot.publicRead };
    }

    if (request.surfaces !== undefined) {
      result = { ...result, surfaces: request.surfaces };
    }

    return result;
  };

  if (snapshot.principal.kind === "unauthenticated") {
    return withOptionalFields({
      action: mappedAction,
      currentGrantRevision: snapshot.currentGrantRevision,
      currentRevocationEpoch: snapshot.currentRevocationEpoch,
      grantRevision: snapshot.currentGrantRevision,
      resource,
      resourceGrant: [],
      revocationEpoch: snapshot.currentRevocationEpoch,
      role: "unauthenticated",
      stateStatus: snapshot.guardState,
      surface: request.surface,
      via: "session",
    });
  }

  if (snapshot.principal.kind === "session") {
    return withOptionalFields({
      action: mappedAction,
      currentGrantRevision: snapshot.currentGrantRevision,
      currentRevocationEpoch: snapshot.currentRevocationEpoch,
      grantRevision: snapshot.principal.grantRevision,
      ownerBound: true,
      resource,
      resourceGrant: ["read", "write-post", "grant-mutate", "policy-admin"],
      revocationEpoch: snapshot.principal.revocationEpoch,
      role: "owner",
      stateStatus: snapshot.guardState,
      surface: request.surface,
      via: "session",
    });
  }

  const scopes =
    snapshot.principal.scope === "read-write"
      ? ["space:read", "space:write"]
      : ["space:read"];

  const resourceGrant: AuthorityFacts["resourceGrant"] =
    snapshot.principal.scope === "read-write"
      ? ["read", "write-post"]
      : ["read"];

  return withOptionalFields({
    action: mappedAction,
    currentGrantRevision: snapshot.currentGrantRevision,
    currentRevocationEpoch: snapshot.currentRevocationEpoch,
    grantRevision: snapshot.principal.grantRevision,
    resource,
    resourceGrant,
    revocationEpoch: snapshot.principal.revocationEpoch,
    role: "internal-member",
    scopes,
    stateStatus: snapshot.guardState,
    surface: request.surface,
    via: "oauth",
  });
};

export const evaluateTdriveAuthority = (
  snapshot: TdriveAuthoritySnapshot,
  request: {
    readonly action: string;
    readonly policyClass: "invoke" | "policy-admin";
    readonly surface: typeof SurfaceKind.Type;
    readonly surfaces?: readonly (typeof SurfaceKind.Type)[] | undefined;
  }
): AuthorityDecision => evaluateAuthority(toAuthorityFacts(snapshot, request));

export const makeTdriveAuthorizeLayer = (
  readSnapshot: Effect.Effect<TdriveAuthoritySnapshot>
) =>
  Layer.succeed(
    Authorize,
    Authorize.of({
      authorize: Effect.fn("TdriveAuthorize.authorize")(
        function* authorize(request) {
          const snapshot = yield* readSnapshot;
          const verdict = evaluateTdriveAuthority(snapshot, request);

          if (verdict === "allow") {
            return yield* Effect.void;
          }

          if (verdict === "deny:unauthenticated") {
            return yield* AuthorizationDenied.refusal(
              request.capabilityName,
              "unauthenticated"
            );
          }

          if (verdict === "deny:unknown-fail-closed") {
            return yield* AuthorizationDenied.refusal(
              request.capabilityName,
              "unknown-fail-closed"
            );
          }

          return yield* AuthorizationDenied.refusal(
            request.capabilityName,
            "forbidden"
          );
        }
      ),
    })
  );
