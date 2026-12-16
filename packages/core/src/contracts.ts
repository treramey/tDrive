import { defineContract } from "@tdrive/capability";
import { Schema } from "effect";

import { TdriveDomainErrorSchema } from "./errors.js";
import { OwedWorkSummarySchema } from "./owed-work.js";
import { SearchModeSchema } from "./ports.js";
import {
  AgentFeedbackInputSchema,
  AgentFeedbackReceiptSchema,
  ApiKeyCreateResponseSchema,
  ApiKeyScopeSchema,
  DashboardFileSchema,
  SemanticStatusSchema,
  SiteCommitResponseSchema,
  TagSchema,
} from "./schemas.js";

const READ_SURFACES = [
  "session",
  "http",
  "rpc",
  "mcp",
  "cli",
  "code-mode",
] as const;

const WRITE_SURFACES = ["session", "http", "rpc", "mcp", "cli"] as const;
const ADMIN_SURFACES = ["session", "http"] as const;

export const whoamiContract = defineContract("whoami", {
  annotations: { idempotent: true, readOnly: true, title: "Who am I" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description: "Show the active credential kind, scope, and deployment origins",
  failure: TdriveDomainErrorSchema,
  http: { method: "GET", path: "/api/capabilities/whoami" },
  input: Schema.Struct({}),
  output: Schema.Struct({
    contentOrigin: Schema.String,
    credentialId: Schema.NullOr(Schema.String),
    dashboardOrigin: Schema.String,
    kind: Schema.Literals(["session", "api-key", "unauthenticated"]),
    scope: Schema.Literals(["read-only", "read-write", "none"]),
  }),
});

export const statusContract = defineContract("status", {
  annotations: { idempotent: true, readOnly: true, title: "Drive status" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description: "Show drive usage, tag count, and semantic search status",
  failure: TdriveDomainErrorSchema,
  http: { method: "GET", path: "/api/capabilities/status" },
  input: Schema.Struct({}),
  output: Schema.Struct({
    fileCount: Schema.Int,
    maxTotalBytes: Schema.Int,
    semantic: SemanticStatusSchema,
    tagCount: Schema.Int,
    totalBytes: Schema.Int,
    trashCount: Schema.Int,
  }),
});

export const listFilesContract = defineContract("listFiles", {
  annotations: { idempotent: true, readOnly: true, title: "List files" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description:
    "List files in tdrive with optional tag filter, trash filter, and cursor pagination",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/listFiles" },
  input: Schema.Struct({
    cursor: Schema.optionalKey(Schema.String),
    limit: Schema.optionalKey(Schema.Int),
    tag: Schema.optionalKey(Schema.String),
    trashed: Schema.optionalKey(Schema.Boolean),
  }),
  output: Schema.Struct({
    files: Schema.Array(DashboardFileSchema),
    nextCursor: Schema.NullOr(Schema.String),
  }),
});

export const searchFilesContract = defineContract("searchFiles", {
  annotations: { idempotent: true, readOnly: true, title: "Search files" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description:
    "Search files by keyword and semantic similarity while preserving unknown semantic availability",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/searchFiles" },
  input: Schema.Struct({
    cursor: Schema.optionalKey(Schema.String),
    limit: Schema.optionalKey(Schema.Int),
    query: Schema.String,
    tag: Schema.optionalKey(Schema.String),
  }),
  output: Schema.Struct({
    files: Schema.Array(DashboardFileSchema),
    mode: SearchModeSchema,
    nextCursor: Schema.NullOr(Schema.String),
    semanticVerdict: Schema.Literals(["pass", "fail", "unknown"]),
  }),
});

export const getFileContract = defineContract("getFile", {
  annotations: { idempotent: true, readOnly: true, title: "Get file" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description: "Read file metadata and tags by id",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/getFile" },
  input: Schema.Struct({
    id: Schema.String,
  }),
  output: Schema.Struct({
    file: DashboardFileSchema,
  }),
});

export const listTagsContract = defineContract("listTags", {
  annotations: { idempotent: true, readOnly: true, title: "List tags" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description: "List all tags with file counts",
  failure: TdriveDomainErrorSchema,
  http: { method: "GET", path: "/api/capabilities/listTags" },
  input: Schema.Struct({}),
  output: Schema.Struct({
    tags: Schema.Array(TagSchema),
  }),
});

export const listOwedWorkContract = defineContract("listOwedWork", {
  annotations: { idempotent: true, readOnly: true, title: "List owed work" },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: READ_SURFACES,
  },
  description:
    "Enumerate pending recovery obligations after any crash or restart (L5)",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/listOwedWork" },
  input: Schema.Struct({
    limit: Schema.optionalKey(Schema.Int),
  }),
  output: OwedWorkSummarySchema,
});

export const renameFileContract = defineContract("renameFile", {
  annotations: { idempotent: true, readOnly: false, title: "Rename file" },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description: "Rename a file display name",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/renameFile" },
  input: Schema.Struct({
    displayName: Schema.String,
    id: Schema.String,
  }),
  output: Schema.Struct({
    file: DashboardFileSchema,
  }),
});

export const createTagContract = defineContract("createTag", {
  annotations: { readOnly: false, title: "Create tag" },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description: "Create a tag",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/createTag" },
  input: Schema.Struct({
    color: Schema.optionalKey(Schema.NullOr(Schema.String)),
    name: Schema.String,
  }),
  output: Schema.Struct({
    tag: TagSchema,
  }),
});

export const updateTagContract = defineContract("updateTag", {
  annotations: { idempotent: true, readOnly: false, title: "Update tag" },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description: "Update a tag name or color",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/updateTag" },
  input: Schema.Struct({
    color: Schema.optionalKey(Schema.NullOr(Schema.String)),
    id: Schema.String,
    name: Schema.optionalKey(Schema.String),
  }),
  output: Schema.Struct({
    tag: TagSchema,
  }),
});

export const deleteTagContract = defineContract("deleteTag", {
  annotations: {
    destructive: true,
    idempotent: true,
    readOnly: false,
    title: "Delete tag",
  },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description: "Delete a tag by id",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/deleteTag" },
  input: Schema.Struct({
    id: Schema.String,
  }),
  output: Schema.Struct({
    deleted: Schema.Literal(true),
    id: Schema.String,
  }),
});

export const setFileTagsContract = defineContract("setFileTags", {
  annotations: { idempotent: true, readOnly: false, title: "Set file tags" },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description: "Replace the tags assigned to a file",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/setFileTags" },
  input: Schema.Struct({
    id: Schema.String,
    names: Schema.Array(Schema.String),
  }),
  output: Schema.Struct({
    file: DashboardFileSchema,
  }),
});

export const publishSiteContract = defineContract("publishSite", {
  annotations: { readOnly: false, title: "Publish static site" },
  authorization: {
    action: "write-post",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description: "Publish a static site bundle as a versioned tdrive site",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/publishSite" },
  input: Schema.Struct({
    assets: Schema.Array(
      Schema.Struct({
        contentBase64: Schema.String,
        contentType: Schema.String,
        path: Schema.String,
      })
    ),
    displayName: Schema.String,
    fileId: Schema.optionalKey(Schema.String),
  }),
  output: SiteCommitResponseSchema,
});

export const sendFeedbackContract = defineContract("send_feedback", {
  annotations: {
    idempotent: true,
    readOnly: false,
    title: "Send agent feedback",
  },
  authorization: {
    action: "read",
    policyClass: "invoke",
    surfaces: WRITE_SURFACES,
  },
  description:
    "Submit a private agent problem report with expected vs actual behavior",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/send_feedback" },
  input: AgentFeedbackInputSchema,
  output: AgentFeedbackReceiptSchema,
});

export const createApiKeyContract = defineContract("createApiKey", {
  annotations: { readOnly: false, title: "Create API key" },
  authorization: {
    action: "policy-admin",
    policyClass: "policy-admin",
    surfaces: ADMIN_SURFACES,
  },
  description:
    "Create a scoped API key (owner session only; invoke credentials cannot modify policy)",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/createApiKey" },
  input: Schema.Struct({
    expiresAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
    name: Schema.String,
    scope: ApiKeyScopeSchema,
  }),
  output: ApiKeyCreateResponseSchema,
});

export const revokeApiKeyContract = defineContract("revokeApiKey", {
  annotations: {
    destructive: true,
    idempotent: true,
    readOnly: false,
    title: "Revoke API key",
  },
  authorization: {
    action: "policy-admin",
    policyClass: "policy-admin",
    surfaces: ADMIN_SURFACES,
  },
  description: "Revoke an API key by id (owner session only)",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/revokeApiKey" },
  input: Schema.Struct({
    id: Schema.String,
  }),
  output: Schema.Struct({
    id: Schema.String,
    revoked: Schema.Literal(true),
  }),
});

export const revokeSessionsContract = defineContract("revokeSessions", {
  annotations: {
    destructive: true,
    readOnly: false,
    title: "Revoke all sessions",
  },
  authorization: {
    action: "policy-admin",
    policyClass: "policy-admin",
    surfaces: ADMIN_SURFACES,
  },
  description: "Revoke active browser sessions (owner session only)",
  failure: TdriveDomainErrorSchema,
  http: { method: "POST", path: "/api/capabilities/revokeSessions" },
  input: Schema.Struct({}),
  output: Schema.Struct({
    revoked: Schema.Int,
  }),
});

export const coreContracts = [
  whoamiContract,
  statusContract,
  listFilesContract,
  searchFilesContract,
  getFileContract,
  listTagsContract,
  listOwedWorkContract,
  renameFileContract,
  createTagContract,
  updateTagContract,
  deleteTagContract,
  setFileTagsContract,
  publishSiteContract,
  sendFeedbackContract,
  createApiKeyContract,
  revokeApiKeyContract,
  revokeSessionsContract,
] as const;
