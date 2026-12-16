import { toCodeMode, toHttpApi, toMcpHandler, toRpc } from "@tdrive/capability";
import {
  AuthAdminPort,
  DependencyUnavailableError,
  DomainValidationError,
  DriveConfigPort,
  FileStorePort,
  OwedWorkPort,
  PrincipalPort,
  ResourceNotFoundError,
  SearchPort,
  SemanticPort,
  SitePublisherPort,
  TagStorePort,
  makeTdriveAuthorizeLayer,
  selectCapabilities,
} from "@tdrive/core";
import type {
  OwedWorkItem,
  TdriveAuthoritySnapshot,
  TdriveDomainError,
} from "@tdrive/core";
import { Effect, Layer } from "effect";

import { feedbackLayer } from "../cartridges/feedback";
import { AppConfig } from "../config";
import { InvalidRequest, NotFound } from "../errors";
import { requestLayer } from "../layer";
import { Auth } from "../services/auth";
import type { AuthorizedCredential } from "../services/auth";
import { Db } from "../services/bindings";
import { Files } from "../services/files";
import { Search } from "../services/search";
import { Sites } from "../services/sites";
import { Tags } from "../services/tags";

export const activeCapabilities = selectCapabilities({
  feedbackEnabled: true,
  sitesEnabled: true,
});

export const httpProjection = toHttpApi("tdrive", "0.1.0", activeCapabilities);

export const mcpProjection = toMcpHandler(
  { name: "tdrive", version: "0.1.0" },
  activeCapabilities
);

export const rpcProjection = toRpc(activeCapabilities);

export const codeModeProjection = toCodeMode(activeCapabilities);

const mapServiceError = (cause: unknown): TdriveDomainError => {
  if (cause instanceof NotFound) {
    return new ResourceNotFoundError({
      id: "unknown",
      resource: cause.message,
      status: 404,
    });
  }

  if (cause instanceof InvalidRequest) {
    return new DomainValidationError({
      field: "input",
      reason: cause.message,
      status: 400,
    });
  }

  return mapStorageError(cause);
};

const mapStorageError = (cause: unknown): DependencyUnavailableError =>
  new DependencyUnavailableError({
    dependency: "tdrive-storage",
    reason: cause instanceof Error ? cause.message : String(cause),
    status: 503,
  });

const decodeBase64 = (value: string): Uint8Array => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
};

const snapshotForCredential = (
  credential: AuthorizedCredential | null
): TdriveAuthoritySnapshot => {
  if (credential === null) {
    return {
      currentGrantRevision: 1,
      currentRevocationEpoch: 1,
      guardState: "known",
      principal: { kind: "unauthenticated" },
    };
  }

  if (credential.kind === "session") {
    return {
      currentGrantRevision: 1,
      currentRevocationEpoch: 1,
      guardState: "known",
      principal: {
        credentialId: credential.credentialId,
        grantRevision: 1,
        kind: "session",
        revocationEpoch: 1,
        scope: "read-write",
      },
    };
  }

  return {
    currentGrantRevision: 1,
    currentRevocationEpoch: 1,
    guardState: "known",
    principal: {
      credentialId: credential.credentialId,
      grantRevision: 1,
      kind: "api-key",
      revocationEpoch: 1,
      scope: credential.scope,
    },
  };
};

export const buildCapabilityLayer = (
  env: Env,
  credential: AuthorizedCredential | null
) => {
  const app = requestLayer(env);

  const bridged = Layer.effectContext(
    Effect.gen(function* bridgePorts() {
      const config = yield* AppConfig;
      const files = yield* Files;
      const tags = yield* Tags;
      const search = yield* Search;
      const sites = yield* Sites;
      const auth = yield* Auth;
      const db = yield* Db;

      const configLayer = Layer.succeed(DriveConfigPort, {
        contentOrigin: config.contentOrigin,
        dashboardOrigin: config.dashboardOrigin,
        maxTotalBytes: config.maxTotalBytes,
        maxUploadBytes: config.maxUploadBytes,
      });

      const principalLayer = Layer.succeed(PrincipalPort, {
        credentialId: credential?.credentialId ?? null,
        kind: credential?.kind ?? "unauthenticated",
        scope: credential?.scope ?? "none",
      });

      const fileStoreLayer = Layer.succeed(
        FileStorePort,
        FileStorePort.of({
          getFile: Effect.fn("Bridge.getFile")((id) =>
            files.detail(id).pipe(
              Effect.map((result) => result.file),
              Effect.mapError(mapServiceError)
            )
          ),
          listFiles: Effect.fn("Bridge.listFiles")((options) =>
            files
              .list(options.trashed === true, {
                cursor: options.cursor ?? null,
                limit: options.limit ?? 50,
              })
              .pipe(Effect.mapError(mapServiceError))
          ),
          renameFile: Effect.fn("Bridge.renameFile")((id, displayName) =>
            files.rename(id, displayName).pipe(
              Effect.map((result) => result.file),
              Effect.mapError(mapServiceError)
            )
          ),
          usageSummary: Effect.fn("Bridge.usageSummary")(() =>
            Effect.gen(function* computeUsage() {
              const [live, trashed, allTags] = yield* Effect.all([
                files.list(false, { cursor: null, limit: 200 }),
                files.list(true, { cursor: null, limit: 200 }),
                tags.list,
              ]);

              const totalBytes = live.files.reduce(
                (sum, file) => sum + file.sizeBytes,
                0
              );

              return {
                fileCount: live.files.length,
                maxTotalBytes: config.maxTotalBytes,
                tagCount: allTags.length,
                totalBytes,
                trashCount: trashed.files.length,
              };
            }).pipe(Effect.mapError(mapServiceError))
          ),
        })
      );

      const tagStoreLayer = Layer.succeed(
        TagStorePort,
        TagStorePort.of({
          createTag: Effect.fn("Bridge.createTag")((input) =>
            tags.create(input).pipe(Effect.mapError(mapServiceError))
          ),
          deleteTag: Effect.fn("Bridge.deleteTag")((id) =>
            tags.remove(id).pipe(Effect.mapError(mapServiceError))
          ),
          listTags: Effect.fn("Bridge.listTags")(() =>
            tags.list.pipe(Effect.mapError(mapServiceError))
          ),
          setFileTags: Effect.fn("Bridge.setFileTags")((fileId, names) =>
            tags.setFileTags(fileId, names).pipe(
              Effect.andThen(files.detail(fileId)),
              Effect.map((detail) => detail.file),
              Effect.mapError(mapServiceError)
            )
          ),
          updateTag: Effect.fn("Bridge.updateTag")((id, input) =>
            tags.update(id, input).pipe(Effect.mapError(mapServiceError))
          ),
        })
      );

      const searchLayer = Layer.succeed(
        SearchPort,
        SearchPort.of({
          searchFiles: Effect.fn("Bridge.searchFiles")((options) =>
            search
              .files({
                cursor: options.cursor ?? null,
                query: options.query,
                tagIds: options.tag === undefined ? [] : [options.tag],
              })
              .pipe(
                Effect.map((result) => ({
                  files: result.files,
                  mode:
                    config.semanticSearch === "required"
                      ? ("hybrid" as const)
                      : ("keyword" as const),
                  nextCursor: result.nextCursor,
                  semanticVerdict:
                    config.semanticSearch === "required"
                      ? ("pass" as const)
                      : ("unknown" as const),
                })),
                Effect.mapError(mapServiceError)
              )
          ),
        })
      );

      const semanticLayer = Layer.succeed(
        SemanticPort,
        SemanticPort.of({
          deleteFileVectors: Effect.fn("Bridge.deleteFileVectors")(
            () => Effect.void
          ),
          indexFileText: Effect.fn("Bridge.indexFileText")(() =>
            Effect.succeed({ chunks: 0 })
          ),
          querySimilar: Effect.fn("Bridge.querySimilar")(() =>
            Effect.succeed({ matches: [], verdict: "unknown" as const })
          ),
          status: Effect.fn("Bridge.semanticStatus")(() =>
            Effect.succeed({
              costNotice:
                config.semanticSearch === "required"
                  ? "Semantic search powered by Workers AI and Vectorize"
                  : "Keyword-only search mode",
              dimensions: config.embeddingDimensions,
              enabled: config.semanticSearch === "required",
              indexedChunks: 0,
              model: config.embeddingModel,
            })
          ),
        })
      );

      const sitesLayer = Layer.succeed(
        SitePublisherPort,
        SitePublisherPort.of({
          enabled: true,
          publishSite: Effect.fn("Bridge.publishSite")(function* publishSite(
            input
          ) {
            const decodedAssets = input.assets.map((asset) => {
              const bytes = decodeBase64(asset.contentBase64);

              return {
                bytes,
                contentType: asset.contentType,
                path: asset.path,
                sizeBytes: bytes.byteLength,
              };
            });

            const sessionInput = {
              assets: decodedAssets.map((a) => ({
                contentType: a.contentType,
                path: a.path,
                sizeBytes: a.sizeBytes,
              })),
              displayName: input.displayName,
            };

            const session = yield* sites.createSession(
              input.fileId === undefined
                ? sessionInput
                : { ...sessionInput, fileId: input.fileId }
            );

            for (const asset of decodedAssets) {
              const stream = new ReadableStream<Uint8Array>({
                start(controller) {
                  controller.enqueue(asset.bytes);
                  controller.close();
                },
              });

              yield* sites.stageAsset({
                body: stream,
                contentLength: String(asset.sizeBytes),
                path: asset.path,
                sessionId: session.sessionId,
              });
            }

            const committed = yield* sites.commit(session.sessionId);

            return {
              ...committed,
              url: `${config.contentOrigin}/s/${committed.file.id}/`,
            };
          }, Effect.mapError(mapServiceError)),
        })
      );

      const authAdminLayer = Layer.succeed(
        AuthAdminPort,
        AuthAdminPort.of({
          createApiKey: Effect.fn("Bridge.createApiKey")((input) =>
            auth
              .createApiKey(input.name, {
                expiresAt: input.expiresAt,
                scope: input.scope,
              })
              .pipe(Effect.mapError(mapServiceError))
          ),
          revokeApiKey: Effect.fn("Bridge.revokeApiKey")((id) =>
            auth.revokeApiKey(id).pipe(Effect.mapError(mapServiceError))
          ),
          revokeSessions: Effect.fn("Bridge.revokeSessions")(() =>
            auth.revokeAllSessions.pipe(
              Effect.map((revoked) => ({ revoked })),
              Effect.mapError(mapServiceError)
            )
          ),
        })
      );

      const owedWorkLayer = Layer.succeed(
        OwedWorkPort,
        OwedWorkPort.of({
          listOwedWork: Effect.fn("Bridge.listOwedWork")(
            function* listOwedWork(nowIso, limit) {
              const items: OwedWorkItem[] = [];

              const pendingIndexes = yield* Effect.tryPromise({
                catch: mapStorageError,
                try: () =>
                  db
                    .prepare(
                      "SELECT id, index_attempts FROM files WHERE deleted_at IS NULL AND index_state IN ('pending', 'running') LIMIT ?"
                    )
                    .bind(limit)
                    .all<{
                      readonly id: string;
                      readonly index_attempts: number;
                    }>(),
              });

              for (const row of pendingIndexes.results) {
                items.push({
                  attempts: row.index_attempts,
                  discoveredAt: nowIso,
                  id: row.id,
                  kind: "semantic-index",
                  reason: "File indexing state is pending or leased",
                });
              }

              const expiredSites = yield* Effect.tryPromise({
                catch: mapStorageError,
                try: () =>
                  db
                    .prepare(
                      "SELECT id FROM site_upload_sessions WHERE expires_at <= ? LIMIT ?"
                    )
                    .bind(nowIso, limit)
                    .all<{ readonly id: string }>(),
              });

              for (const row of expiredSites.results) {
                items.push({
                  attempts: 0,
                  discoveredAt: nowIso,
                  id: row.id,
                  kind: "expired-site-session",
                  reason: "Expired site upload session awaiting cleanup",
                });
              }

              return { items, total: items.length };
            }
          ),
        })
      );

      const authorizeLayer = makeTdriveAuthorizeLayer(
        Effect.succeed(snapshotForCredential(credential))
      );

      return yield* Layer.build(
        Layer.mergeAll(
          configLayer,
          principalLayer,
          fileStoreLayer,
          tagStoreLayer,
          searchLayer,
          semanticLayer,
          sitesLayer,
          feedbackLayer,
          authAdminLayer,
          owedWorkLayer,
          authorizeLayer
        )
      );
    })
  );

  return bridged.pipe(Layer.provide(app));
};
