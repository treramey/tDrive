import { implement } from "@tdrive/capability";
import { DateTime, Effect } from "effect";

import {
  createApiKeyContract,
  createTagContract,
  deleteTagContract,
  getFileContract,
  listFilesContract,
  listOwedWorkContract,
  listTagsContract,
  publishSiteContract,
  renameFileContract,
  revokeApiKeyContract,
  revokeSessionsContract,
  searchFilesContract,
  sendFeedbackContract,
  setFileTagsContract,
  statusContract,
  updateTagContract,
  whoamiContract,
} from "./contracts.js";
import { OwedWorkPort } from "./owed-work.js";
import {
  AuthAdminPort,
  DriveConfigPort,
  FeedbackPort,
  FileStorePort,
  PrincipalPort,
  SearchPort,
  SemanticPort,
  SitePublisherPort,
  TagStorePort,
} from "./ports.js";

export const whoami = implement(
  whoamiContract,
  Effect.fn("Capability.whoami")(function* whoamiHandler() {
    const config = yield* DriveConfigPort;
    const principal = yield* PrincipalPort;

    return {
      contentOrigin: config.contentOrigin,
      credentialId: principal.credentialId,
      dashboardOrigin: config.dashboardOrigin,
      kind: principal.kind,
      scope: principal.scope,
    };
  })
);

export const status = implement(
  statusContract,
  Effect.fn("Capability.status")(function* statusHandler() {
    const files = yield* FileStorePort;
    const semantic = yield* SemanticPort;

    const [usage, semanticStatus] = yield* Effect.all([
      files.usageSummary(),
      semantic.status(),
    ]);

    return {
      fileCount: usage.fileCount,
      maxTotalBytes: usage.maxTotalBytes,
      semantic: semanticStatus,
      tagCount: usage.tagCount,
      totalBytes: usage.totalBytes,
      trashCount: usage.trashCount,
    };
  })
);

export const listFiles = implement(
  listFilesContract,
  Effect.fn("Capability.listFiles")(function* listFilesHandler(input) {
    const files = yield* FileStorePort;

    return yield* files.listFiles(input);
  })
);

export const searchFiles = implement(
  searchFilesContract,
  Effect.fn("Capability.searchFiles")(function* searchFilesHandler(input) {
    const search = yield* SearchPort;

    return yield* search.searchFiles(input);
  })
);

export const getFile = implement(
  getFileContract,
  Effect.fn("Capability.getFile")(function* getFileHandler(input) {
    const files = yield* FileStorePort;
    const file = yield* files.getFile(input.id);

    return { file };
  })
);

export const listTags = implement(
  listTagsContract,
  Effect.fn("Capability.listTags")(function* listTagsHandler() {
    const tags = yield* TagStorePort;
    const list = yield* tags.listTags();

    return { tags: list };
  })
);

export const listOwedWork = implement(
  listOwedWorkContract,
  Effect.fn("Capability.listOwedWork")(function* listOwedWorkHandler(input) {
    const owed = yield* OwedWorkPort;
    const now = yield* DateTime.now;
    const nowIso = DateTime.formatIso(now);

    return yield* owed.listOwedWork(nowIso, input.limit ?? 100);
  })
);

export const renameFile = implement(
  renameFileContract,
  Effect.fn("Capability.renameFile")(function* renameFileHandler(input) {
    const files = yield* FileStorePort;
    const file = yield* files.renameFile(input.id, input.displayName);

    return { file };
  })
);

export const createTag = implement(
  createTagContract,
  Effect.fn("Capability.createTag")(function* createTagHandler(input) {
    const tags = yield* TagStorePort;
    const tag = yield* tags.createTag(input);

    return { tag };
  })
);

export const updateTag = implement(
  updateTagContract,
  Effect.fn("Capability.updateTag")(function* updateTagHandler(input) {
    const tags = yield* TagStorePort;

    const tag = yield* tags.updateTag(input.id, {
      color: input.color,
      name: input.name,
    });

    return { tag };
  })
);

export const deleteTag = implement(
  deleteTagContract,
  Effect.fn("Capability.deleteTag")(function* deleteTagHandler(input) {
    const tags = yield* TagStorePort;
    yield* tags.deleteTag(input.id);

    return { deleted: true as const, id: input.id };
  })
);

export const setFileTags = implement(
  setFileTagsContract,
  Effect.fn("Capability.setFileTags")(function* setFileTagsHandler(input) {
    const tags = yield* TagStorePort;
    const file = yield* tags.setFileTags(input.id, input.names);

    return { file };
  })
);

export const publishSite = implement(
  publishSiteContract,
  Effect.fn("Capability.publishSite")(function* publishSiteHandler(input) {
    const publisher = yield* SitePublisherPort;

    return yield* publisher.publishSite(input);
  })
);

export const send_feedback = implement(
  sendFeedbackContract,
  Effect.fn("Capability.send_feedback")(function* sendFeedbackHandler(input) {
    const feedback = yield* FeedbackPort;

    return yield* feedback.recordFeedback(input);
  })
);

export const createApiKey = implement(
  createApiKeyContract,
  Effect.fn("Capability.createApiKey")(function* createApiKeyHandler(input) {
    const admin = yield* AuthAdminPort;

    return yield* admin.createApiKey(input);
  })
);

export const revokeApiKey = implement(
  revokeApiKeyContract,
  Effect.fn("Capability.revokeApiKey")(function* revokeApiKeyHandler(input) {
    const admin = yield* AuthAdminPort;
    yield* admin.revokeApiKey(input.id);

    return { id: input.id, revoked: true as const };
  })
);

export const revokeSessions = implement(
  revokeSessionsContract,
  Effect.fn("Capability.revokeSessions")(function* revokeSessionsHandler() {
    const admin = yield* AuthAdminPort;

    return yield* admin.revokeSessions();
  })
);

export const baseCapabilities = [
  whoami,
  status,
  listFiles,
  searchFiles,
  getFile,
  listTags,
  listOwedWork,
  renameFile,
  createTag,
  updateTag,
  deleteTag,
  setFileTags,
  createApiKey,
  revokeApiKey,
  revokeSessions,
] as const;

export const allCapabilities = [
  ...baseCapabilities,
  publishSite,
  send_feedback,
] as const;

export const selectCapabilities = (options: {
  readonly feedbackEnabled: boolean;
  readonly sitesEnabled: boolean;
}) =>
  [
    ...baseCapabilities,
    ...(options.sitesEnabled ? [publishSite] : []),
    ...(options.feedbackEnabled ? [send_feedback] : []),
  ] as const;
