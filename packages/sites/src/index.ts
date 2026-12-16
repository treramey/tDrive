import {
  DomainValidationError,
  SitePublisherPort,
  normalizeSitePath,
} from "@tdrive/core";
import type { SiteCommitResponse, SitePublishAssetInput } from "@tdrive/core";
import { Effect, Layer } from "effect";

export { declareSitesResources } from "./infra.js";

export interface SiteCommitAdapter {
  readonly commit: (input: {
    readonly assets: readonly (SitePublishAssetInput & {
      readonly normalizedPath: string;
    })[];
    readonly displayName: string;
    readonly fileId?: string | undefined;
  }) => Effect.Effect<SiteCommitResponse, DomainValidationError>;
}

export const makeSitePublisherLayer = (adapter: SiteCommitAdapter) =>
  Layer.succeed(
    SitePublisherPort,
    SitePublisherPort.of({
      enabled: true,
      publishSite: Effect.fn("Sites.publishSite")(function* publishSite(input) {
        const normalizedAssets: (SitePublishAssetInput & {
          readonly normalizedPath: string;
        })[] = [];

        for (const asset of input.assets) {
          const normalizedPath = yield* Effect.try({
            catch: () =>
              new DomainValidationError({
                field: "assets.path",
                reason: `Unsafe site asset path: ${asset.path}`,
                status: 400,
              }),
            try: () => normalizeSitePath(asset.path),
          });

          normalizedAssets.push({ ...asset, normalizedPath });
        }

        if (
          !normalizedAssets.some(
            (asset) => asset.normalizedPath === "index.html"
          )
        ) {
          return yield* new DomainValidationError({
            field: "assets",
            reason: "Published site must include index.html",
            status: 400,
          });
        }

        return yield* adapter.commit({
          assets: normalizedAssets,
          displayName: input.displayName,
          fileId: input.fileId,
        });
      }),
    })
  );
