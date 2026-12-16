import { Schema } from "effect";

const CONFUSABLE_SEPARATORS =
  /[\u2044\u2215\u2216\u2572\u29F5\u29F8\u29F9\uFE68\uFF0F\uFF3C]/u;

const CONTROL_OR_BIDI = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

const WINDOWS_DRIVE = /^[a-zA-Z]:/u;

export const hasAsciiControlCharacters = (value: string) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.codePointAt(index) ?? 0;

    if (code < 32 || code === 127) {
      return true;
    }
  }

  return false;
};

export class InvalidSitePath extends Schema.TaggedError<
  InvalidSitePath,
  { readonly brand: unique symbol }
>()("InvalidSitePath", {
  path: Schema.String,
  reason: Schema.String,
}) {
  override get message(): string {
    return `${this.reason}: ${this.path}`;
  }
}

export const normalizeSitePath = (value: string) => {
  if (
    value.length === 0 ||
    value.length > 768 ||
    value.startsWith("/") ||
    value.startsWith("\\") ||
    WINDOWS_DRIVE.test(value) ||
    value.includes("\\") ||
    CONFUSABLE_SEPARATORS.test(value) ||
    CONTROL_OR_BIDI.test(value) ||
    value.normalize("NFKC") !== value
  ) {
    throw new InvalidSitePath({
      path: value,
      reason: "Site asset path is unsafe",
    });
  }

  const segments = value.split("/");

  if (
    segments.some(
      (segment) =>
        segment.length === 0 ||
        segment.length > 255 ||
        segment === "." ||
        segment === ".."
    )
  ) {
    throw new InvalidSitePath({
      path: value,
      reason: "Site asset path is unsafe",
    });
  }

  return segments.join("/");
};

export const sitePathCandidates = (value: string) => {
  if (value === "") {
    return ["index.html"];
  }

  if (value.endsWith("/")) {
    const directory = normalizeSitePath(value.slice(0, -1));

    return [`${directory}/index.html`];
  }

  const exact = normalizeSitePath(value);

  return [exact, `${exact}/index.html`];
};

export const FileSummarySchema = Schema.Struct({
  contentType: Schema.String,
  createdAt: Schema.String,
  displayName: Schema.String,
  downloadCount: Schema.Int,
  expiresAt: Schema.NullOr(Schema.String),
  id: Schema.String,
  indexAttempts: Schema.Int,
  indexError: Schema.NullOr(Schema.String),
  indexState: Schema.Literals([
    "pending",
    "running",
    "ready",
    "failed",
    "disabled",
  ]),
  indexedVersion: Schema.NullOr(Schema.Int),
  kind: Schema.Literals(["file", "site"]),
  lastDownloadAt: Schema.NullOr(Schema.String),
  public: Schema.Boolean,
  sizeBytes: Schema.Int,
  version: Schema.Int,
});

export type FileSummary = typeof FileSummarySchema.Type;

export const TagSchema = Schema.Struct({
  color: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  fileCount: Schema.Int,
  id: Schema.String,
  name: Schema.String,
  normalizedName: Schema.String,
});

export type Tag = typeof TagSchema.Type;

export const DashboardFileSchema = Schema.Struct({
  contentType: Schema.String,
  createdAt: Schema.String,
  deletedAt: Schema.NullOr(Schema.String),
  displayName: Schema.String,
  downloadCount: Schema.Int,
  expiresAt: Schema.NullOr(Schema.String),
  htmlForcedPublic: Schema.Boolean,
  id: Schema.String,
  indexAttempts: Schema.Int,
  indexError: Schema.NullOr(Schema.String),
  indexState: Schema.Literals([
    "pending",
    "running",
    "ready",
    "failed",
    "disabled",
  ]),
  indexedVersion: Schema.NullOr(Schema.Int),
  kind: Schema.Literals(["file", "site"]),
  lastDownloadAt: Schema.NullOr(Schema.String),
  public: Schema.Boolean,
  sizeBytes: Schema.Int,
  tags: Schema.Array(TagSchema),
  updatedAt: Schema.String,
  version: Schema.Int,
});

export type DashboardFile = typeof DashboardFileSchema.Type;

export const FileVersionSchema = Schema.Struct({
  contentType: Schema.String,
  createdAt: Schema.String,
  sizeBytes: Schema.Int,
  version: Schema.Int,
});

export type FileVersion = typeof FileVersionSchema.Type;

export const FileDetailSchema = Schema.Struct({
  file: DashboardFileSchema,
  versions: Schema.Array(FileVersionSchema),
});

export type FileDetail = typeof FileDetailSchema.Type;

export const SemanticStatusSchema = Schema.Struct({
  costNotice: Schema.String,
  dimensions: Schema.Int,
  enabled: Schema.Boolean,
  indexedChunks: Schema.Int,
  model: Schema.String,
});

export type SemanticStatus = typeof SemanticStatusSchema.Type;

export const FileListResponseSchema = Schema.Struct({
  contentOrigin: Schema.String,
  files: Schema.Array(DashboardFileSchema),
  maxUploadBytes: Schema.Int,
  nextCursor: Schema.NullOr(Schema.String),
  semantic: SemanticStatusSchema,
  tags: Schema.Array(TagSchema),
});

export type FileListResponse = typeof FileListResponseSchema.Type;

export const FileDetailResponseSchema = Schema.Struct({
  availableTags: Schema.Array(TagSchema),
  contentOrigin: Schema.String,
  file: DashboardFileSchema,
  maxUploadBytes: Schema.Int,
  nextVersionsCursor: Schema.NullOr(Schema.String),
  semanticEnabled: Schema.Boolean,
  versions: Schema.Array(FileVersionSchema),
});

export type FileDetailResponse = typeof FileDetailResponseSchema.Type;

export const FileContentLinkResponseSchema = Schema.Struct({
  expiresAt: Schema.NullOr(Schema.String),
  public: Schema.Boolean,
  url: Schema.String,
  version: Schema.Int,
});

export type FileContentLinkResponse = typeof FileContentLinkResponseSchema.Type;

export const FileMutationSchema = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("visibility"),
    public: Schema.Boolean,
  }),
  Schema.Struct({
    action: Schema.Literal("trash"),
  }),
  Schema.Struct({
    action: Schema.Literal("restore"),
  }),
  Schema.Struct({
    action: Schema.Literal("expiration"),
    expiresAt: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    action: Schema.Literal("reindex"),
  }),
  Schema.Struct({
    action: Schema.Literal("rename"),
    displayName: Schema.String,
  }),
  Schema.Struct({
    action: Schema.Literal("restore-version"),
    version: Schema.Int,
  }),
  Schema.Struct({
    action: Schema.Literal("purge"),
  }),
]);

export type FileMutation = typeof FileMutationSchema.Type;

export const FileMutationResponseSchema = Schema.Struct({
  file: DashboardFileSchema,
  forcedPublic: Schema.Boolean,
});

export type FileMutationResponse = typeof FileMutationResponseSchema.Type;

export const TagCreateSchema = Schema.Struct({
  color: Schema.optionalKey(Schema.NullOr(Schema.String)),
  name: Schema.String,
});

export type TagCreate = typeof TagCreateSchema.Type;

export const TagUpdateSchema = Schema.Struct({
  color: Schema.optionalKey(Schema.NullOr(Schema.String)),
  name: Schema.optionalKey(Schema.String),
});

export type TagUpdate = typeof TagUpdateSchema.Type;

export const TagListResponseSchema = Schema.Struct({
  tags: Schema.Array(TagSchema),
});

export type TagListResponse = typeof TagListResponseSchema.Type;

export const TagResponseSchema = Schema.Struct({
  tag: TagSchema,
});

export type TagResponse = typeof TagResponseSchema.Type;

export const FileTagsUpdateSchema = Schema.Struct({
  names: Schema.Array(Schema.String),
});

export type FileTagsUpdate = typeof FileTagsUpdateSchema.Type;

export const FileTagsResponseSchema = Schema.Struct({
  file: DashboardFileSchema,
});

export type FileTagsResponse = typeof FileTagsResponseSchema.Type;

export const UploadResponseSchema = Schema.Struct({
  file: FileSummarySchema,
  forcedPublic: Schema.Boolean,
  url: Schema.String,
});

export type UploadResponse = typeof UploadResponseSchema.Type;

export const SiteManifestAssetSchema = Schema.Struct({
  contentType: Schema.String,
  path: Schema.String,
  sizeBytes: Schema.Int,
});

export type SiteManifestAsset = typeof SiteManifestAssetSchema.Type;

export const SiteSessionCreateSchema = Schema.Struct({
  assets: Schema.Array(SiteManifestAssetSchema),
  displayName: Schema.String,
  fileId: Schema.optionalKey(Schema.String),
});

export type SiteSessionCreate = typeof SiteSessionCreateSchema.Type;

export const SiteSessionResponseSchema = Schema.Struct({
  expiresAt: Schema.String,
  fileId: Schema.String,
  sessionId: Schema.String,
  version: Schema.Int,
});

export type SiteSessionResponse = typeof SiteSessionResponseSchema.Type;

export const SiteAssetResponseSchema = Schema.Struct({
  contentType: Schema.String,
  path: Schema.String,
  sizeBytes: Schema.Int,
});

export type SiteAssetResponse = typeof SiteAssetResponseSchema.Type;

export const SiteCommitResponseSchema = Schema.Struct({
  assetCount: Schema.Int,
  cleanupPending: Schema.Boolean,
  file: FileSummarySchema,
  url: Schema.String,
});

export type SiteCommitResponse = typeof SiteCommitResponseSchema.Type;

export const AuthCheckResponseSchema = Schema.Struct({
  ok: Schema.Literal(true),
});

export const SessionsRevokedResponseSchema = Schema.Struct({
  revoked: Schema.Int,
});

export const PasscodeLoginSchema = Schema.Struct({
  passcode: Schema.String,
});

export const ApiKeyScopeSchema = Schema.Literals(["read-only", "read-write"]);

export type ApiKeyScope = typeof ApiKeyScopeSchema.Type;

export const ApiKeyCreateSchema = Schema.Struct({
  expiresAt: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.String,
  scope: Schema.optional(ApiKeyScopeSchema),
});

export const ApiKeySchema = Schema.Struct({
  createdAt: Schema.String,
  expiresAt: Schema.NullOr(Schema.String),
  id: Schema.String,
  lastUsedAt: Schema.NullOr(Schema.String),
  name: Schema.String,
  prefix: Schema.String,
  revokedAt: Schema.NullOr(Schema.String),
  scope: ApiKeyScopeSchema,
});

export type ApiKey = typeof ApiKeySchema.Type;

export const ApiKeyListResponseSchema = Schema.Struct({
  keys: Schema.Array(ApiKeySchema),
});

export const ApiKeyCreateResponseSchema = Schema.Struct({
  key: ApiKeySchema,
  token: Schema.String,
});

export const DeviceAuthorizationCreateSchema = Schema.Struct({
  name: Schema.String,
});

export const DeviceAuthorizationResponseSchema = Schema.Struct({
  deviceCode: Schema.String,
  expiresIn: Schema.Int,
  interval: Schema.Int,
  userCode: Schema.String,
  verificationUri: Schema.String,
  verificationUriComplete: Schema.String,
});

export const DeviceApprovalSchema = Schema.Struct({
  userCode: Schema.String,
});

export const DeviceTokenRequestSchema = Schema.Struct({
  deviceCode: Schema.String,
});

export const DeviceTokenResponseSchema = Schema.Struct({
  apiKey: Schema.String,
});

export const DevicePendingResponseSchema = Schema.Struct({
  status: Schema.Literals(["authorization_pending", "slow_down"]),
});

export const ErrorResponseSchema = Schema.Struct({
  error: Schema.String,
});

export const API_KEY_PATTERN =
  /^adr_(?<prefix>[A-Za-z0-9]{8})_(?<secret>[A-Za-z0-9_-]{24,})$/u;

export const PasskeyIdSchema = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9_-]{1,1400}$/u)
);

export const PasskeySchema = Schema.Struct({
  backedUp: Schema.Boolean,
  createdAt: Schema.String,
  currentSession: Schema.Boolean,
  deviceType: Schema.Literals(["singleDevice", "multiDevice"]),
  id: PasskeyIdSchema,
  lastUsedAt: Schema.NullOr(Schema.String),
  name: Schema.String,
});

export type Passkey = typeof PasskeySchema.Type;

export const PasskeyListResponseSchema = Schema.Struct({
  passkeys: Schema.Array(PasskeySchema),
});

export const PasskeyEnrollSchema = Schema.Struct({
  name: Schema.String,
  passcode: Schema.String,
});

export const PasskeyRemovalResponseSchema = Schema.Struct({
  signedOut: Schema.Boolean,
});

export const AgentFeedbackKindSchema = Schema.Literals([
  "bug",
  "friction",
  "docs",
  "conformance",
]);

export const AgentFeedbackInputSchema = Schema.Struct({
  actual: Schema.String,
  agent: Schema.optionalKey(Schema.String),
  expected: Schema.String,
  kind: AgentFeedbackKindSchema,
  subject: Schema.String,
  workaround: Schema.optionalKey(Schema.String),
});

export type AgentFeedbackInput = typeof AgentFeedbackInputSchema.Type;

export const AgentFeedbackReceiptSchema = Schema.Struct({
  digest: Schema.String,
  merged: Schema.Boolean,
  recordedAt: Schema.String,
  status: Schema.Literals(["open", "reopened"]),
});

export type AgentFeedbackReceipt = typeof AgentFeedbackReceiptSchema.Type;
