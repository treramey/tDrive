import { describe, expect, it } from "@effect/vitest";
import { ThumbnailPort } from "@tdrive/core";
import { Effect } from "effect";

import { makeThumbnailLayer } from "../src/index.js";

describe("@tdrive/thumbnails cartridge", () => {
  it.effect("captures and stores webp thumbnail through ThumbnailPort", () =>
    Effect.gen(function* testRender() {
      const stored: string[] = [];

      const layer = makeThumbnailLayer(
        {
          captureWebp: () => Promise.resolve(new Uint8Array([82, 73, 70, 70])),
        },
        {
          store: (fileId, version) => {
            stored.push(`${fileId}:v${version}`);

            return Promise.resolve();
          },
        }
      );

      const result = yield* Effect.gen(function* render() {
        const port = yield* ThumbnailPort;

        return yield* port.renderSiteThumbnail({
          fileId: "s1",
          url: "https://files.example/s/s1/",
          version: 2,
        });
      }).pipe(Effect.provide(layer));

      expect(result.rendered).toBe(true);
      expect(stored).toEqual(["s1:v2"]);
    })
  );
});
