import { DependencyUnavailableError, ThumbnailPort } from "@tdrive/core";
import { Effect, Layer } from "effect";

export { declareThumbnailBindings } from "./infra.js";

export interface BrowserRendererLike {
  readonly captureWebp: (url: string) => Promise<Uint8Array>;
}

export interface ThumbnailSinkLike {
  readonly store: (
    fileId: string,
    version: number,
    bytes: Uint8Array
  ) => Promise<void>;
}

export const makeThumbnailLayer = (
  renderer: BrowserRendererLike,
  sink: ThumbnailSinkLike
) =>
  Layer.succeed(
    ThumbnailPort,
    ThumbnailPort.of({
      enabled: true,
      renderSiteThumbnail: Effect.fn("Thumbnails.renderSiteThumbnail")(
        function* renderSiteThumbnail({ fileId, url, version }) {
          const bytes = yield* Effect.tryPromise({
            catch: (cause) =>
              new DependencyUnavailableError({
                dependency: "browser-rendering",
                reason: cause instanceof Error ? cause.message : String(cause),
                status: 503,
              }),
            try: () => renderer.captureWebp(url),
          });

          yield* Effect.tryPromise({
            catch: (cause) =>
              new DependencyUnavailableError({
                dependency: "r2-thumbnails",
                reason: cause instanceof Error ? cause.message : String(cause),
                status: 503,
              }),
            try: () => sink.store(fileId, version, bytes),
          });

          return { rendered: true };
        }
      ),
    })
  );
