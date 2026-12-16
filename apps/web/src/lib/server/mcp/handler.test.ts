import { describe, expect, it } from "@effect/vitest";

import { mcpAllowedHostnames } from "./handler";
import { READ_TOOL_NAMES, WRITE_TOOL_NAMES } from "./server";

describe("MCP handler policy", () => {
  it("allows the dashboard host plus loopback", () => {
    expect(mcpAllowedHostnames("https://drive.example.com")).toEqual([
      "drive.example.com",
      "localhost",
      "127.0.0.1",
    ]);
    expect(mcpAllowedHostnames("http://localhost:5173")).toEqual([
      "localhost",
      "127.0.0.1",
    ]);
  });

  it("keeps write tools off the read-only list and policy-admin tools off MCP (L1/L2)", () => {
    for (const name of WRITE_TOOL_NAMES) {
      expect(new Set<string>(READ_TOOL_NAMES).has(name)).toBe(false);
    }

    expect(READ_TOOL_NAMES).toContain("searchFiles");
    expect(WRITE_TOOL_NAMES).toContain("publishSite");
    expect(WRITE_TOOL_NAMES).not.toContain("createApiKey");
    expect(WRITE_TOOL_NAMES).not.toContain("revokeApiKey");
  });
});
