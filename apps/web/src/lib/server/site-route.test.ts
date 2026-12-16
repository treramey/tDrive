import { readFileSync } from "node:fs";

import { sitePathCandidates } from "@tdrive/core";
import { describe, expect, it } from "vitest";

const routeSource = readFileSync(
  new URL("../../routes/s/[id]/[...path]/+server.ts", import.meta.url),
  "utf8"
);

import { normalize_path as normalizePath } from "../../../node_modules/@sveltejs/kit/src/utils/url.js";

describe("static site route canonicalization", () => {
  it("configures the endpoint to preserve both slash forms without redirects", () => {
    expect(routeSource).toMatch(/export const trailingSlash = ['"]ignore['"];/);
    expect(normalizePath("/s/site-id/", "ignore")).toBe("/s/site-id/");
    expect(normalizePath("/s/site-id/app.js", "ignore")).toBe(
      "/s/site-id/app.js"
    );
  });

  it("keeps relative assets under the stable slash-terminated site root", () => {
    const root = new URL("/s/site-id/", "https://content.example.com");
    expect(new URL("assets/app.js", root).pathname).toBe(
      "/s/site-id/assets/app.js"
    );
    expect(
      new URL(
        "assets/app.js",
        new URL("/s/site-id", "https://content.example.com")
      ).pathname
    ).toBe("/s/assets/app.js");
  });

  it("keeps relative assets inside a signed unavailable-site preview path", () => {
    const root = new URL(
      "/s/site-id/@grant/3/1785154500/abcdefghijklmnopqrstuvwxyzABCDEFGH123456789/",
      "https://content.example.com"
    );

    expect(new URL("assets/app.js", root).pathname).toBe(
      "/s/site-id/@grant/3/1785154500/abcdefghijklmnopqrstuvwxyzABCDEFGH123456789/assets/app.js"
    );
  });

  it("preserves exact assets and directory index resolution", () => {
    expect(sitePathCandidates("app.js")).toEqual([
      "app.js",
      "app.js/index.html",
    ]);
    expect(sitePathCandidates("docs/")).toEqual(["docs/index.html"]);
  });
});
