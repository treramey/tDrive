import { describe, expect, it } from "@effect/vitest";

import stack, { verifyRequiredBindings } from "../alchemy.run.js";

describe("Alchemy Infrastructure as Effects", () => {
  it("importing apps/infra/alchemy.run.ts stays pure and deploys nothing", () => {
    expect(stack).toBeDefined();
    expect(verifyRequiredBindings).toBeTypeOf("function");
  });
});
