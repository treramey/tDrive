import type { Verdict } from "@tdrive/capability";
import { Context, Schema } from "effect";
import type { Effect } from "effect";

import type { TdriveDomainError } from "./errors.js";
import type {
  AgentFeedbackInput,
  AgentFeedbackReceipt,
  ApiKey,
  ApiKeyScope,
  DashboardFile,
  SemanticStatus,
  SiteCommitResponse,
  Tag,
} from "./schemas.js";

export interface DriveConfigValue {
  readonly contentOrigin: string;
  readonly dashboardOrigin: string;
  readonly maxTotalBytes: number;
  readonly maxUploadBytes: number;
}

export class DriveConfigPort extends Context.Service<
  DriveConfigPort,
  DriveConfigValue
>()("@tdrive/core/ports/DriveConfigPort") {}

export interface DrivePrincipalInfo {
  readonly credentialId: string | null;
  readonly kind: "session" | "api-key" | "unauthenticated";
  readonly scope: ApiKeyScope | "none";
}

export class PrincipalPort extends Context.Service<
  PrincipalPort,
  DrivePrincipalInfo
>()("@tdrive/core/ports/PrincipalPort") {}

export interface DriveUsageSummary {
  readonly fileCount: number;
  readonly maxTotalBytes: number;
  readonly tagCount: number;
  readonly totalBytes: number;
  readonly trashCount: number;
}

export interface FileStorePortService {
  readonly getFile: (
    id: string
  ) => Effect.Effect<DashboardFile, TdriveDomainError>;
  readonly listFiles: (options: {
    readonly cursor?: string | undefined;
    readonly limit?: number | undefined;
    readonly tag?: string | undefined;
    readonly trashed?: boolean | undefined;
  }) => Effect.Effect<
    {
      readonly files: readonly DashboardFile[];
      readonly nextCursor: string | null;
    },
    TdriveDomainError
  >;
  readonly renameFile: (
    id: string,
    displayName: string
  ) => Effect.Effect<DashboardFile, TdriveDomainError>;
  readonly usageSummary: () => Effect.Effect<
    DriveUsageSummary,
    TdriveDomainError
  >;
}

export class FileStorePort extends Context.Service<
  FileStorePort,
  FileStorePortService
>()("@tdrive/core/ports/FileStorePort") {}

export interface TagStorePortService {
  readonly createTag: (input: {
    readonly color?: string | null | undefined;
    readonly name: string;
  }) => Effect.Effect<Tag, TdriveDomainError>;
  readonly deleteTag: (id: string) => Effect.Effect<void, TdriveDomainError>;
  readonly listTags: () => Effect.Effect<readonly Tag[], TdriveDomainError>;
  readonly setFileTags: (
    fileId: string,
    names: readonly string[]
  ) => Effect.Effect<DashboardFile, TdriveDomainError>;
  readonly updateTag: (
    id: string,
    input: {
      readonly color?: string | null | undefined;
      readonly name?: string | undefined;
    }
  ) => Effect.Effect<Tag, TdriveDomainError>;
}

export class TagStorePort extends Context.Service<
  TagStorePort,
  TagStorePortService
>()("@tdrive/core/ports/TagStorePort") {}

export const SearchModeSchema = Schema.Literals([
  "keyword",
  "hybrid",
  "semantic-unavailable",
]);

export type SearchMode = typeof SearchModeSchema.Type;

export interface SearchResultPage {
  readonly files: readonly DashboardFile[];
  readonly mode: SearchMode;
  readonly nextCursor: string | null;
  readonly semanticVerdict: Verdict;
}

export interface SearchPortService {
  readonly searchFiles: (options: {
    readonly cursor?: string | undefined;
    readonly limit?: number | undefined;
    readonly query: string;
    readonly tag?: string | undefined;
  }) => Effect.Effect<SearchResultPage, TdriveDomainError>;
}

export class SearchPort extends Context.Service<
  SearchPort,
  SearchPortService
>()("@tdrive/core/ports/SearchPort") {}

export interface SemanticMatch {
  readonly fileId: string;
  readonly score: number;
}

export interface SemanticQueryOutcome {
  readonly matches: readonly SemanticMatch[];
  readonly verdict: Verdict;
}

export interface SemanticPortService {
  readonly deleteFileVectors: (
    fileId: string
  ) => Effect.Effect<void, TdriveDomainError>;
  readonly indexFileText: (input: {
    readonly fileId: string;
    readonly text: string;
    readonly version: number;
  }) => Effect.Effect<{ readonly chunks: number }, TdriveDomainError>;
  readonly querySimilar: (
    query: string,
    limit: number
  ) => Effect.Effect<SemanticQueryOutcome, TdriveDomainError>;
  readonly status: () => Effect.Effect<SemanticStatus, TdriveDomainError>;
}

export class SemanticPort extends Context.Service<
  SemanticPort,
  SemanticPortService
>()("@tdrive/core/ports/SemanticPort") {}

export interface ThumbnailPortService {
  readonly enabled: boolean;
  readonly renderSiteThumbnail: (input: {
    readonly fileId: string;
    readonly url: string;
    readonly version: number;
  }) => Effect.Effect<{ readonly rendered: boolean }, TdriveDomainError>;
}

export class ThumbnailPort extends Context.Service<
  ThumbnailPort,
  ThumbnailPortService
>()("@tdrive/core/ports/ThumbnailPort") {}

export interface SitePublishAssetInput {
  readonly contentBase64: string;
  readonly contentType: string;
  readonly path: string;
}

export interface SitePublisherPortService {
  readonly enabled: boolean;
  readonly publishSite: (input: {
    readonly assets: readonly SitePublishAssetInput[];
    readonly displayName: string;
    readonly fileId?: string | undefined;
  }) => Effect.Effect<SiteCommitResponse, TdriveDomainError>;
}

export class SitePublisherPort extends Context.Service<
  SitePublisherPort,
  SitePublisherPortService
>()("@tdrive/core/ports/SitePublisherPort") {}

export interface FeedbackPortService {
  readonly enabled: boolean;
  readonly recordFeedback: (
    input: AgentFeedbackInput
  ) => Effect.Effect<AgentFeedbackReceipt, TdriveDomainError>;
}

export class FeedbackPort extends Context.Service<
  FeedbackPort,
  FeedbackPortService
>()("@tdrive/core/ports/FeedbackPort") {}

export interface AuthAdminPortService {
  readonly createApiKey: (input: {
    readonly expiresAt?: string | null | undefined;
    readonly name: string;
    readonly scope: ApiKeyScope;
  }) => Effect.Effect<
    { readonly key: ApiKey; readonly token: string },
    TdriveDomainError
  >;
  readonly revokeApiKey: (id: string) => Effect.Effect<void, TdriveDomainError>;
  readonly revokeSessions: () => Effect.Effect<
    { readonly revoked: number },
    TdriveDomainError
  >;
}

export class AuthAdminPort extends Context.Service<
  AuthAdminPort,
  AuthAdminPortService
>()("@tdrive/core/ports/AuthAdminPort") {}

export interface GuardCheckResult {
  readonly retryAfterSeconds: number | null;
  readonly verdict: Verdict;
}

export interface AuthGuardPortService {
  readonly checkRateLimit: (key: string) => Effect.Effect<GuardCheckResult>;
  readonly recordFailure: (key: string) => Effect.Effect<GuardCheckResult>;
  readonly reset: (key: string) => Effect.Effect<void>;
}

export class AuthGuardPort extends Context.Service<
  AuthGuardPort,
  AuthGuardPortService
>()("@tdrive/core/ports/AuthGuardPort") {}

export interface BlobStorePortService {
  readonly deleteObject: (
    key: string
  ) => Effect.Effect<void, TdriveDomainError>;
  readonly getObject: (
    key: string
  ) => Effect.Effect<Uint8Array | null, TdriveDomainError>;
  readonly putObject: (
    key: string,
    body: Uint8Array,
    contentType: string
  ) => Effect.Effect<void, TdriveDomainError>;
}

export class BlobStorePort extends Context.Service<
  BlobStorePort,
  BlobStorePortService
>()("@tdrive/core/ports/BlobStorePort") {}
