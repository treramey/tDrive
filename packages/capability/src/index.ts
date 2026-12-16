export {
  ActorWatch,
  watchActor,
  type ActorEvent,
  type ActorSnapshot,
  type ActorWatchService,
  type WatchableActor,
} from "./actor-watch.js";

export { Approval, ApprovalDenied, type ApprovalService } from "./approval.js";

export {
  ActionClass,
  AuthorityInput,
  AuthorityVector,
  AuthorityVectors,
  AuthorityVerdict,
  PrincipalKind,
  ResourceKind,
  SurfaceKind,
  TrustTier,
  evaluateAuthority,
  verifyAuthorityPdp,
  type AuthorityCase,
  type AuthorityFacts,
  type AuthorityMismatch,
  type AuthorityPdp,
  type Verdict as AuthorityDecision,
} from "./authority-matrix.js";

export {
  AuthorizationDenied,
  Authorize,
  CurrentSurface,
  type AuthorizationRequest,
  type AuthorizationSpec,
  type AuthorizeService,
} from "./authorize.js";

export { CallWatch, type Around, type CallWatchService } from "./call-watch.js";

export {
  evaluateAuthorityPure,
  evaluateVerdictVector,
  verifyAuthorityProfile,
  verifyAuthorityVectors,
  verifyVerdictVectors,
  type ConformanceVector,
  type VerdictInput,
  type WireFacts,
} from "./conformance.js";

export {
  defineContract,
  failureSchemaOf,
  type Annotations,
  type AnyCapability,
  type AnyContract,
  type ApprovalRequirement,
  type AuthorizationRequirement,
  type Capability,
  type Contract,
  type ContractFailureOf,
  type ContractOf,
  type DefineContractOptions,
  type FailureOf,
  type FailureSchemaOf,
  type HttpMethod,
  type HttpRoute,
  type HttpRouteOf,
  type InputOf,
  type InputSchema,
  type NameOf,
  type OutputOf,
  type PathParamNames,
  type PlainSchema,
  type RequirementsOf,
  type RouteParamsCheck,
} from "./contract.js";

export { aroundHandlers, implement } from "./implement.js";

export {
  ExecuteError,
  ExecuteInput,
  ExecuteResult,
  toCodeMode,
} from "./to-code-mode.js";

export { toCommand, type ToCommandOptions } from "./to-command.js";

export {
  toHttpApi,
  toOpenApiDocument,
  type HttpDispatchResult,
} from "./to-http-api.js";

export { toRpc, type ContractsOf, type RpcProjection } from "./to-rpc.js";

export {
  toRpcGroup,
  type RpcGroupProjection,
  type RpcOf,
  type RpcsOf,
} from "./to-rpc-group.js";

export {
  toMcpHandler,
  toToolkit,
  type McpServerMeta,
  type ToolkitProjection,
  type ToolsOf,
} from "./to-toolkit.js";

export {
  assessEvidenceCompleteness,
  combineGateVerdicts,
  combineVerdicts,
  createReadingDecoder,
  evaluateGate,
  gateVerdictAllows,
  isVerifiedReading,
  meet,
  meetGate,
  refineVerdict,
  toCountsOnly,
  verdictAllows,
  type EvidenceAssessment,
  type GateVerdict,
  type Verdict,
  type VerifiedReading,
} from "./verdict.js";

export { wireFailureSchema } from "./wire-failure.js";
