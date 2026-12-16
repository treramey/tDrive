import {
  docxMediaType,
  maxDocxPreviewBytes,
  maxPreviewBytes,
  previewKind,
} from "$lib/file-preview";
import { runEdge } from "$lib/server/edge";
import { InvalidRequest, StorageError } from "$lib/server/errors";
import { Auth, authorizeRequest } from "$lib/server/services/auth";
import { Blobs } from "$lib/server/services/blobs";
import { Files } from "$lib/server/services/files";
import { Effect } from "effect";

import type { RequestHandler } from "./$types";

const requestedVersion = (url: URL) => {
  const value = url.searchParams.get("v");

  if (value === null) return;
  const version = Number(value);

  if (!Number.isSafeInteger(version) || version < 1) {
    throw new InvalidRequest({
      status: 400,
      message: "Version must be a positive integer",
    });
  }

  return version;
};

export const GET: RequestHandler = ({ cookies, params, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      const blobs = yield* Blobs;
      const files = yield* Files;
      yield* authorizeRequest(auth, request, url, cookies);

      const version = yield* Effect.try({
        try: () => requestedVersion(url),
        catch: (cause) =>
          cause instanceof InvalidRequest
            ? cause
            : new InvalidRequest({
                status: 400,
                message: "Version is invalid",
              }),
      });

      const content = yield* files.findContent(params.id, version, true);

      const kind = previewKind(
        content.file.displayName,
        content.file.contentType
      );

      if (!kind) {
        return yield* new InvalidRequest({
          status: 400,
          message: "Preview unavailable for this file",
        });
      }

      if (
        content.file.sizeBytes >
        (kind === "docx" ? maxDocxPreviewBytes : maxPreviewBytes)
      ) {
        return yield* new InvalidRequest({
          status: 413,
          message: "File is too large to preview",
        });
      }

      if (kind === "docx") {
        const object = yield* blobs.get(content.r2Key);

        if (object.size > maxDocxPreviewBytes) {
          yield* Effect.tryPromise({
            try: () => object.body.cancel(),
            catch: (cause) =>
              new StorageError({ operation: "cancel docx preview", cause }),
          });

          return yield* new InvalidRequest({
            status: 413,
            message: "File is too large to preview",
          });
        }

        return new Response(object.body, {
          headers: {
            "Cache-Control": "private, no-store",
            "Content-Type": docxMediaType,
            "Content-Length": String(object.size),
            "X-Adrive-Preview-Kind": kind,
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      const body = yield* blobs.readTextPrefix(content.r2Key, maxPreviewBytes);

      return new Response(body, {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "text/plain; charset=utf-8",
          "X-Adrive-Preview-Kind": kind,
        },
      });
    })
  );
