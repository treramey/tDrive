import { describe, expect, it } from "@effect/vitest";
import { SitePublisherPort } from "@tdrive/core";
import { Effect } from "effect";

import { makeSitePublisherLayer } from "../src/index.js";

describe("@tdrive/sites cartridge", () => {
  it.effect(
    "rejects traversal paths and missing index.html before adapter commit",
    () =>
      Effect.gen(function* testValidation() {
        const publisher = yield* SitePublisherPort;

        const badPath = yield* Effect.exit(
          publisher.publishSite({
            assets: [
              {
                contentBase64: "PGgxPg==",
                contentType: "text/html",
                path: "../evil.html",
              },
            ],
            displayName: "bad",
          })
        );

        const missingIndex = yield* Effect.exit(
          publisher.publishSite({
            assets: [
              {
                contentBase64: "Ym9keQ==",
                contentType: "text/css",
                path: "style.css",
              },
            ],
            displayName: "no-index",
          })
        );

        expect(badPath._tag).toBe("Failure");
        expect(missingIndex._tag).toBe("Failure");
      }).pipe(
        Effect.provide(
          makeSitePublisherLayer({
            commit: Effect.fn("TestSites.commit")(() =>
              Effect.die("must not commit")
            ),
          })
        )
      )
  );
});
