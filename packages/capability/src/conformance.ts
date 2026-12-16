import type {
  AuthorityFacts,
  Verdict as Decision,
} from "./authority-matrix.js";
import {
  assessEvidenceCompleteness,
  combineGateVerdicts,
  combineVerdicts,
  createReadingDecoder,
  evaluateGate,
  gateVerdictAllows,
  meetGate,
  refineVerdict,
  verdictAllows,
} from "./verdict.js";
import type { EvidenceAssessment, GateVerdict, Verdict } from "./verdict.js";

export * from "./verdict.js";

const surfaces = new Set(["session", "http", "rpc", "mcp", "cli", "code-mode"]);

const domains = {
  channel: "board",
  inbox: "inbox",
  "managed-workspace": "space",
  "member-workspace": "space",
  "org-policy": "space",
  "personal-workspace": "space",
};

const operations = {
  claim: "claim",
  "grant-mutate": "grant-mutate",
  "inbox-deliver": "deliver",
  "inbox-read": "read",
  "inbox-wake": "wake",
  "policy-admin": "policy-admin",
  read: "read",
  "write-post": "write",
};

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

type WireField<A> = A extends string
  ? string
  : A extends readonly string[]
    ? readonly string[]
    : A;

export type WireFacts = {
  [K in keyof AuthorityFacts]: WireField<AuthorityFacts[K]>;
};

const validOptions = (f: WireFacts) =>
  (f.surfaces === undefined ||
    (Array.isArray(f.surfaces) &&
      f.surfaces.every((s: string) => surfaces.has(s)))) &&
  Array.isArray(f.resourceGrant) &&
  f.resourceGrant.every((a: string) => Object.keys(operations).includes(a)) &&
  (f.scopes === undefined ||
    (Array.isArray(f.scopes) &&
      f.scopes.every((scope) => String(scope) === scope))) &&
  (f.peerGrant === undefined ||
    ["active", "absent", "unknown", "expired", "revoked", "reverse"].includes(
      f.peerGrant
    )) &&
  [
    f.ownerBound,
    f.channelCreation,
    f.publicRead,
    f.ownInbox,
    f.explicitClaimElevation,
  ].every((v) => [undefined, true, false].includes(v));

const complete = (f: WireFacts): f is AuthorityFacts =>
  f !== null &&
  f !== undefined &&
  [
    "owner",
    "internal-member",
    "external-collaborator",
    "unauthenticated",
  ].includes(f.role) &&
  ["session", "local-jwt", "federated-jwt", "oauth"].includes(f.via) &&
  Object.keys(domains).includes(f.resource) &&
  Object.keys(operations).includes(f.action) &&
  surfaces.has(f.surface) &&
  validOptions(f) &&
  natural(f.grantRevision) &&
  natural(f.revocationEpoch) &&
  natural(f.currentGrantRevision) &&
  natural(f.currentRevocationEpoch) &&
  ["known", "unknown", "expired", "missing", "unreachable"].includes(
    f.stateStatus
  );

const administrative = (a: AuthorityFacts["action"]) =>
  a === "grant-mutate" || a === "policy-admin";

const roleAllows = ({
  role,
  action,
  channelCreation,
  explicitClaimElevation,
}: AuthorityFacts) => {
  if (role === "owner") {
    return true;
  }

  if (administrative(action) || channelCreation === true) {
    return false;
  }

  return (
    role === "internal-member" ||
    ["read", "write-post", "inbox-deliver"].includes(action) ||
    (action === "claim" && explicitClaimElevation === true)
  );
};

const credentialAllows = ({
  via,
  role,
  action,
  ownerBound,
  resource,
  scopes = [],
}: AuthorityFacts) => {
  if (via === "oauth") {
    const domain = domains[resource];

    return (
      scopes.includes(`${domain}:${operations[action]}`) ||
      (!administrative(action) && scopes.includes(`${domain}:*`))
    );
  }

  if (via === "session") {
    return action !== "inbox-deliver" && action !== "inbox-read";
  }

  if (via === "federated-jwt") {
    return role === "external-collaborator" && action !== "claim";
  }

  return (
    (!administrative(action) || ownerBound === true) &&
    (role !== "external-collaborator" || action !== "claim")
  );
};

const resourceAllows = ({
  resource,
  action,
  resourceGrant,
  ownInbox,
  peerGrant,
}: AuthorityFacts) => {
  if (!resourceGrant.includes(action)) {
    return false;
  }

  if (resource === "org-policy") {
    return administrative(action);
  }

  if (resource === "inbox") {
    return (
      (action === "inbox-read" && ownInbox === true) ||
      (action === "inbox-deliver" && peerGrant === "active")
    );
  }

  return ["read", "write-post", "claim", "grant-mutate"].includes(action);
};

export const evaluateAuthorityPure = (f: WireFacts): Decision => {
  if (
    !complete(f) ||
    f.stateStatus !== "known" ||
    f.grantRevision !== f.currentGrantRevision ||
    f.revocationEpoch !== f.currentRevocationEpoch ||
    (f.action === "inbox-deliver" && f.peerGrant === "unknown")
  ) {
    return "deny:unknown-fail-closed";
  }

  const reachable = f.surfaces === undefined || f.surfaces.includes(f.surface);

  if (f.role === "unauthenticated") {
    return reachable &&
      f.publicRead === true &&
      f.action === "read" &&
      f.resource !== "inbox" &&
      f.resource !== "org-policy"
      ? "allow"
      : "deny:unauthenticated";
  }

  return reachable && roleAllows(f) && credentialAllows(f) && resourceAllows(f)
    ? "allow"
    : "deny:forbidden";
};

export interface ConformanceVector<Input, Result = string | boolean> {
  readonly id: string;
  readonly input: Input;
  readonly expected: Result;
}

const verify = <Facts, Result extends string | boolean | number>(
  vectors: readonly ConformanceVector<Facts, Result>[],
  evaluate: (input: Facts) => Result
) => {
  const ids = new Set<string>();

  const mismatches: {
    readonly id: string;
    readonly expected: Result;
    readonly actual: Result;
  }[] = [];

  if (vectors.length === 0) {
    throw new Error("Empty conformance suite");
  }

  for (const { id } of vectors) {
    if (!id || !id.trim() || ids.has(id)) {
      throw new Error(`Missing or repeated vector id: ${id}`);
    }

    ids.add(id);
  }

  for (const { id, input, expected } of vectors) {
    const actual = evaluate(input);

    if (expected !== actual) {
      mismatches.push({ actual, expected, id });
    }
  }

  return {
    mismatches,
    passed: vectors.length - mismatches.length,
    total: vectors.length,
  };
};

export const verifyAuthorityProfile = verify;

export const verifyAuthorityVectors = (
  vectors: readonly ConformanceVector<WireFacts>[],
  evaluate: (facts: AuthorityFacts) => Decision = evaluateAuthorityPure
) =>
  verifyAuthorityProfile(vectors, (input) => {
    if (!complete(input)) {
      throw new Error("Malformed authority facts");
    }

    return evaluate(input);
  });

export interface VerdictInput {
  readonly op: string;
  readonly values?: readonly string[];
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Conformance vectors deliberately pass arbitrary raw inputs including forged objects.
  readonly raw?: unknown;
}

const countDecoder = createReadingDecoder(
  (raw: VerdictInput["raw"]) =>
    Number.isSafeInteger(raw) && Number(raw) >= 0 ? Number(raw) : undefined,
  (n) => (n === 0 ? "pass" : "fail")
);

const parseVerdict = (v: string | undefined): Verdict => {
  if (v === "pass" || v === "fail" || v === "unknown") {
    return v;
  }

  throw new Error("Invalid verdict");
};

const parseGateVerdict = (v: string | undefined): GateVerdict =>
  v === "retired" ? v : parseVerdict(v);

export const evaluateVerdictVector = ({
  op,
  values = [],
  raw,
}: VerdictInput):
  | GateVerdict
  | EvidenceAssessment["completeness"]
  | boolean => {
  if (op === "meetGate" && values.length === 2) {
    return meetGate(parseGateVerdict(values[0]), parseGateVerdict(values[1]));
  }

  if (op === "combineGates") {
    return combineGateVerdicts(values.map(parseGateVerdict));
  }

  if (op === "allowsGate" && values.length === 1) {
    return gateVerdictAllows(parseGateVerdict(values[0]));
  }

  if (op === "completeness" || op === "assessment") {
    const evidence = assessEvidenceCompleteness(values.map(parseGateVerdict));

    return op === "completeness" ? evidence.completeness : evidence.verdict;
  }

  if (op === "combine") {
    return combineVerdicts(values.map(parseVerdict));
  }

  if (op === "refine" && values.length === 2) {
    return refineVerdict(parseVerdict(values[0]), parseVerdict(values[1]));
  }

  if (op === "allows" && values.length === 1) {
    return verdictAllows(parseVerdict(values[0]));
  }

  if (op === "forged") {
    return evaluateGate(countDecoder, raw);
  }

  if (op === "decode" || op === "copy") {
    const reading = countDecoder.read(raw);

    return evaluateGate(countDecoder, op === "copy" ? { ...reading } : reading);
  }

  throw new Error(`Invalid verdict operation: ${op}`);
};

export const verifyVerdictVectors = (
  vectors: readonly ConformanceVector<VerdictInput>[],
  evaluate = evaluateVerdictVector
) => verify(vectors, evaluate);
