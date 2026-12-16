import { describe, expect, it } from "@effect/vitest";

import { declareDatabase, makeD1SqlLayer } from "../src/index.js";

describe("@tdrive/database D1 cartridge", () => {
  it("exports typed D1 binding tag, SQL layer, and Alchemy declaration", () => {
    expect(makeD1SqlLayer).toBeTypeOf("function");
    expect(declareDatabase).toBeTypeOf("function");
  });
});
